import { browserSlotEnvironment, type SlotEnvironment } from '../placement'
import type { PaneCommand, PaneHistory, PaneRect, PaneViewport } from './pane-command'
import { paneRadiusOf, paneViewportOf, sameRect, sameViewport, windowRectOf } from './pane-geometry'
import { notePaneLocation, paneLocationOf } from './pane-locations'

export type PaneSender = (command: PaneCommand) => Promise<boolean>

export type PaneEnvironment = SlotEnvironment & {
  requestFrame: (run: () => void) => number
  cancelFrame: (handle: number) => void
  observeDocument: (onChange: () => void) => () => void
}

export const browserPaneEnvironment: PaneEnvironment = {
  ...browserSlotEnvironment,
  requestFrame: (run) => requestAnimationFrame(() => run()),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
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

export type PaneOverlayObserver = (open: boolean) => void

export type PaneSync = {
  apply: (url: string) => void
  setOverlay: (open: boolean) => void
  retry: (command: PaneCommand) => void
  stop: () => void
}

const MEASURE_EVENTS = ['scroll', 'resize'] as const

const requestedUrlByTarget = new Map<string, string>()
const ownerGenerations = new Map<string | undefined, number>()
let generations = 0

type PanePlacement = { rect: PaneRect; radius: number; viewport: PaneViewport | undefined }

const roundedBy = (radius: number): { radius?: number } => (radius > 0 ? { radius } : {})

const scaledTo = (viewport: PaneViewport | undefined): { viewport?: PaneViewport } =>
  viewport === undefined ? {} : { viewport }

const samePlacement = ({ a, b }: { a: PanePlacement | undefined; b: PanePlacement }): boolean =>
  a !== undefined &&
  sameRect(a.rect, b.rect) &&
  a.radius === b.radius &&
  sameViewport(a.viewport, b.viewport)

const layoutOf = (element: HTMLElement): PaneViewport => ({
  width: element.offsetWidth,
  height: element.offsetHeight,
})

export function createPaneSync(args: {
  element: HTMLElement
  id: string | undefined
  url: string
  send: PaneSender
  profileId?: string | undefined
  history?: PaneHistory | undefined
  environment?: PaneEnvironment | undefined
}): PaneSync {
  const { element, send, environment = browserPaneEnvironment } = args
  const target = args.id
  const history = args.history
  let url = args.url
  let shown = false
  let sent: PanePlacement | undefined
  let frame: number | undefined
  let inFlight = false
  const queued: PaneCommand[] = []
  let overlay = false
  let stopped = false

  generations += 1
  const generation = generations
  ownerGenerations.set(target, generation)

  // A place the pane is only counts once the shell accepted the command that took it there. Noting
  // the address up front used to make one dropped command permanent: the next attempt saw a location
  // the pane was never at and skipped the navigation.
  const noteDelivered = (command: PaneCommand): void => {
    if (command.kind === 'navigate' || command.kind === 'show')
      notePaneLocation({ id: target ?? '', url: command.url })
  }

  const push = (command: PaneCommand): void => {
    const tail = queued[queued.length - 1]
    if (command.kind === 'setRect' && tail?.kind === 'setRect') queued[queued.length - 1] = command
    else queued.push(command)
  }

  const owns = (): boolean => ownerGenerations.get(target) === generation

  const deliver = (command: PaneCommand): void => {
    if (stopped && (command.kind !== 'hide' || !owns())) return
    if (inFlight) {
      push(command)
      return
    }
    inFlight = true
    void send(command)
      .catch(() => false)
      .then((accepted) => {
        if (accepted === true) noteDelivered(command)
        inFlight = false
        const next = queued.shift()
        if (next !== undefined) deliver(next)
      })
  }

  const requestedUrl = (): string | undefined =>
    target === undefined ? undefined : requestedUrlByTarget.get(target)

  const rememberUrl = (next: string): void => {
    if (target !== undefined) requestedUrlByTarget.set(target, next)
  }

  const alreadyAt = (next: string): boolean => paneLocationOf(target ?? '') === next

  const requestNavigation = (next: string): void => {
    rememberUrl(next)
    deliver({ kind: 'navigate', url: next })
  }

  const placementNow = (): PanePlacement | undefined => {
    const rect = windowRectOf(element)
    if (rect.width <= 0 || rect.height <= 0) return undefined
    const viewport = paneViewportOf({ rect, layout: layoutOf(element) })
    return { rect, radius: paneRadiusOf(element), viewport }
  }

  const hideWhenUnplaced = (): void => {
    if (!shown) return
    shown = false
    sent = undefined
    deliver({ kind: 'hide' })
  }

  const showWhenPlaced = (): void => {
    const placement = placementNow()
    if (placement === undefined) return
    const { rect, radius, viewport } = placement
    shown = true
    sent = placement
    const previous = requestedUrl()
    const restored = history && (previous === undefined || args.profileId) ? { history } : {}
    const profile = args.profileId ? { profileId: args.profileId } : {}
    deliver({
      kind: 'show',
      url,
      rect,
      ...roundedBy(radius),
      ...scaledTo(viewport),
      ...restored,
      ...profile,
    })
    const moved = previous !== undefined && previous !== url
    if (moved && !alreadyAt(url)) requestNavigation(url)
    rememberUrl(url)
  }

  const flush = (): void => {
    frame = undefined
    if (stopped) return
    if (!shown) {
      showWhenPlaced()
      return
    }
    const placement = placementNow()
    if (placement === undefined) {
      hideWhenUnplaced()
      return
    }
    if (samePlacement({ a: sent, b: placement })) return
    sent = placement
    deliver({
      kind: 'setRect',
      rect: placement.rect,
      ...roundedBy(placement.radius),
      ...scaledTo(placement.viewport),
    })
  }

  const schedule = (): void => {
    if (stopped || frame !== undefined) return
    frame = environment.requestFrame(flush)
  }

  const measure = (): void => {
    if (stopped) return
    if (shown) schedule()
    else showWhenPlaced()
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
        rememberUrl(next)
        return
      }
      requestNavigation(next)
    },
    setOverlay: (open) => {
      if (stopped || overlay === open) return
      overlay = open
      deliver({ kind: 'overlay', open })
    },
    stop: () => {
      if (stopped) return
      stopped = true
      if (frame !== undefined) environment.cancelFrame(frame)
      frame = undefined
      for (const stop of stops) stop()
      queued.length = 0
      void Promise.resolve().then(() => {
        if (!owns()) return
        deliver({ kind: 'hide' })
      })
    },
    retry: (command) => {
      if (stopped) return
      deliver(command)
    },
  }
}
