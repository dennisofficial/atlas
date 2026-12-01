import { browserSlotEnvironment, type SlotEnvironment } from '../placement'
import type { PaneCommand, PaneRect } from './pane-command'
import { coveredOf, paneRadiusOf, sameRect, windowRectOf, type SamplePoint } from './pane-geometry'
import { notePaneLocation, paneLocationOf } from './pane-locations'

export type PaneSender = (command: PaneCommand) => Promise<boolean>

export type PaneEnvironment = SlotEnvironment & {
  requestFrame: (run: () => void) => number
  cancelFrame: (handle: number) => void
  topAt: (point: SamplePoint) => Element | null
  observeDocument: (onChange: () => void) => () => void
}

export const browserPaneEnvironment: PaneEnvironment = {
  ...browserSlotEnvironment,
  requestFrame: (run) => requestAnimationFrame(() => run()),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
  topAt: ({ x, y }) => document.elementFromPoint(x, y),
  observeDocument: (onChange) => {
    const observer = new MutationObserver(onChange)
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
    })
    return () => observer.disconnect()
  },
}

export type PaneSync = { apply: (url: string) => void; stop: () => void }

const MEASURE_EVENTS = ['scroll', 'resize'] as const

const requestedUrlByTarget = new Map<string, string>()

type PanePlacement = { rect: PaneRect; radius: number }

const roundedBy = (radius: number): { radius?: number } => (radius > 0 ? { radius } : {})

const samePlacement = ({ a, b }: { a: PanePlacement | undefined; b: PanePlacement }): boolean =>
  a !== undefined && sameRect(a.rect, b.rect) && a.radius === b.radius

export function createPaneSync(args: {
  element: HTMLElement
  id: string
  url: string
  send: PaneSender
  environment?: PaneEnvironment | undefined
}): PaneSync {
  const { element, send, environment = browserPaneEnvironment } = args
  let url = args.url
  let shown = false
  let sent: PanePlacement | undefined
  let pending: PanePlacement | undefined
  let frame: number | undefined
  let inFlight = false
  let queued: PaneCommand | undefined
  let obscured = false
  let stopped = false

  // A place the pane is only counts once the shell accepted the command that took it there. Noting
  // the address up front used to make one dropped command permanent: the next attempt saw a location
  // the pane was never at and skipped the navigation.
  const noteDelivered = (command: PaneCommand): void => {
    if (command.kind === 'navigate' || command.kind === 'show')
      notePaneLocation({ id: args.id, url: command.url })
  }

  const deliver = (command: PaneCommand): void => {
    if (stopped && command.kind !== 'hide') return
    if (inFlight) {
      queued = command
      return
    }
    inFlight = true
    void send(command)
      .catch(() => false)
      .then((accepted) => {
        if (accepted === true) noteDelivered(command)
        inFlight = false
        const next = queued
        queued = undefined
        if (next !== undefined) deliver(next)
      })
  }

  const alreadyAt = (target: string): boolean => paneLocationOf(args.id) === target

  const requestNavigation = (target: string): void => {
    requestedUrlByTarget.set(args.id, target)
    deliver({ kind: 'navigate', url: target })
  }

  const probe = (): void => {
    if (stopped || !shown || sent === undefined) return
    const next = coveredOf({ slot: element, rect: sent.rect, topAt: environment.topAt })
    if (next === obscured) return
    obscured = next
    deliver({ kind: 'setObscured', obscured: next })
  }

  const flush = (): void => {
    frame = undefined
    const placement = pending
    pending = undefined
    if (placement !== undefined && !samePlacement({ a: sent, b: placement })) {
      sent = placement
      deliver({ kind: 'setRect', rect: placement.rect, ...roundedBy(placement.radius) })
    }
    probe()
  }

  const schedule = (): void => {
    if (stopped || frame !== undefined) return
    frame = environment.requestFrame(flush)
  }

  const measure = (): void => {
    if (stopped) return
    const rect = windowRectOf(element)
    if (rect.width <= 0 || rect.height <= 0) return
    const radius = paneRadiusOf(element)
    const placement = { rect, radius }
    if (!shown) {
      shown = true
      sent = placement
      const previous = requestedUrlByTarget.get(args.id)
      deliver({ kind: 'show', url, rect, ...roundedBy(radius) })
      const moved = previous !== undefined && previous !== url
      if (moved && !alreadyAt(url)) requestNavigation(url)
      requestedUrlByTarget.set(args.id, url)
      probe()
      return
    }
    if (pending === undefined && samePlacement({ a: sent, b: placement })) return
    pending = placement
    schedule()
  }

  const stops = [
    environment.observeResize({ element, onResize: measure }),
    ...MEASURE_EVENTS.map((type) => environment.listen({ type, onEvent: measure })),
    environment.observeDocument(schedule),
  ]

  measure()

  return {
    apply: (next) => {
      if (stopped || next === url) return
      url = next
      if (!shown) return
      if (alreadyAt(next)) {
        requestedUrlByTarget.set(args.id, next)
        return
      }
      requestNavigation(next)
    },
    stop: () => {
      if (stopped) return
      stopped = true
      if (frame !== undefined) environment.cancelFrame(frame)
      frame = undefined
      for (const stop of stops) stop()
      queued = undefined
      void send({ kind: 'hide' }).catch(() => false)
    },
  }
}
