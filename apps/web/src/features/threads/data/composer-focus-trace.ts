import { isDesktopHost } from '@/features/desktop/desktop-attributes'
import { elapsedMs } from '@/lib/analytics/perf'
import { routePatternOf } from '@/lib/analytics/route-navigation'

export const COMPOSER_FOCUS_LOST_EVENT = 'composer_focus_lost'

export enum EComposerFocusLossReason {
  ElementBlur = 'element_blur',
  WindowBlur = 'window_blur',
  PageHide = 'pagehide',
  Unmount = 'unmount',
}

export interface ComposerFocusReport {
  event: typeof COMPOSER_FOCUS_LOST_EVENT
  props: Record<string, unknown>
  atUnload: boolean
}

interface ElementDescription {
  tag: string
  role: string | null
  slot: string | null
}

interface FocusInterval {
  reported: boolean
  pageHidden: boolean
}

interface PointerSample {
  at: number
  target: ElementDescription | null
}

interface LossArgs {
  reason: EComposerFocusLossReason
  relatedTarget: Element | null
}

const SLOT_SELECTOR = '[data-slot]'

function descriptionOf(element: Element | null): ElementDescription | null {
  if (element === null) return null
  return {
    tag: element.tagName.toLowerCase(),
    role: element.getAttribute('role'),
    slot: element.closest(SLOT_SELECTOR)?.getAttribute('data-slot') ?? null,
  }
}

function lossProps(args: {
  loss: LossArgs
  at: number
  textarea: HTMLTextAreaElement
  lastInput: { at: number; documentFocused: boolean } | undefined
  lastKeydownAt: number | undefined
  pointer: PointerSample | undefined
}): Record<string, unknown> {
  const pointer = args.pointer
  return {
    reason: args.loss.reason,
    route: routePatternOf(window.location.pathname),
    desktop: isDesktopHost(window),
    document_focused: document.hasFocus(),
    visibility: document.visibilityState,
    textarea_connected: args.textarea.isConnected,
    textarea_disabled: args.textarea.disabled,
    active_after: descriptionOf(document.activeElement),
    related_target: descriptionOf(args.loss.relatedTarget),
    ms_since_input:
      args.lastInput === undefined ? null : elapsedMs({ from: args.lastInput.at, to: args.at }),
    document_focused_during_last_input: args.lastInput?.documentFocused ?? null,
    ms_since_keydown:
      args.lastKeydownAt === undefined
        ? null
        : elapsedMs({ from: args.lastKeydownAt, to: args.at }),
    ms_since_pointer: pointer === undefined ? null : elapsedMs({ from: pointer.at, to: args.at }),
    pointer_target: pointer?.target ?? null,
    page_age_ms: elapsedMs({ from: 0, to: args.at }),
  }
}

export function startComposerFocusTrace(args: {
  textarea: HTMLTextAreaElement
  report: (report: ComposerFocusReport) => void
}): () => void {
  const { textarea, report } = args
  const focusedAtStart = document.activeElement === textarea
  let interval: FocusInterval | undefined = focusedAtStart
    ? { reported: false, pageHidden: false }
    : undefined
  let sampleTimer: ReturnType<typeof setTimeout> | undefined
  let lastInput: { at: number; documentFocused: boolean } | undefined
  let lastKeydownAt: number | undefined
  let pointer: PointerSample | undefined

  const cancelSample = (): void => {
    if (sampleTimer === undefined) return
    clearTimeout(sampleTimer)
    sampleTimer = undefined
  }

  const beginInterval = (): void => {
    cancelSample()
    interval = { reported: false, pageHidden: false }
  }

  const send = (loss: LossArgs): void => {
    const at = performance.now()
    report({
      event: COMPOSER_FOCUS_LOST_EVENT,
      props: lossProps({ loss, at, textarea, lastInput, lastKeydownAt, pointer }),
      atUnload: loss.reason === EComposerFocusLossReason.PageHide,
    })
  }

  const emit = ({ one, loss }: { one: FocusInterval; loss: LossArgs }): void => {
    if (one.reported) return
    one.reported = true
    send(loss)
  }

  const currentInterval = (): FocusInterval | undefined =>
    interval !== undefined && !interval.reported ? interval : undefined

  const handleFocus = (): void => beginInterval()

  const handleWindowFocus = (): void => {
    if (document.activeElement === textarea) beginInterval()
  }

  const handleBlur = (event: FocusEvent): void => {
    const one = currentInterval()
    if (one === undefined || sampleTimer !== undefined) return
    const relatedTarget = event.relatedTarget instanceof Element ? event.relatedTarget : null
    sampleTimer = setTimeout(() => {
      sampleTimer = undefined
      if (interval !== one) return
      emit({ one, loss: { reason: EComposerFocusLossReason.ElementBlur, relatedTarget } })
    }, 0)
  }

  const handleWindowBlur = (): void => {
    const one = currentInterval()
    if (one === undefined) return
    emit({ one, loss: { reason: EComposerFocusLossReason.WindowBlur, relatedTarget: null } })
  }

  const handlePageHide = (): void => {
    const one = interval
    if (one === undefined || one.pageHidden) return
    if (document.activeElement !== textarea && sampleTimer === undefined) return
    one.pageHidden = true
    one.reported = true
    cancelSample()
    send({ reason: EComposerFocusLossReason.PageHide, relatedTarget: null })
  }

  const handlePointerDown = (event: Event): void => {
    pointer = {
      at: performance.now(),
      target: descriptionOf(event.target instanceof Element ? event.target : null),
    }
  }

  const handleInput = (): void => {
    lastInput = { at: performance.now(), documentFocused: document.hasFocus() }
  }

  const handleKeyDown = (): void => {
    lastKeydownAt = performance.now()
  }

  textarea.addEventListener('focus', handleFocus)
  textarea.addEventListener('blur', handleBlur)
  textarea.addEventListener('input', handleInput)
  textarea.addEventListener('keydown', handleKeyDown)
  window.addEventListener('blur', handleWindowBlur)
  window.addEventListener('focus', handleWindowFocus)
  window.addEventListener('pagehide', handlePageHide)
  document.addEventListener('pointerdown', handlePointerDown, true)

  return () => {
    textarea.removeEventListener('focus', handleFocus)
    textarea.removeEventListener('blur', handleBlur)
    textarea.removeEventListener('input', handleInput)
    textarea.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('blur', handleWindowBlur)
    window.removeEventListener('focus', handleWindowFocus)
    window.removeEventListener('pagehide', handlePageHide)
    document.removeEventListener('pointerdown', handlePointerDown, true)
    cancelSample()
    const one = interval
    interval = undefined
    if (one !== undefined && !one.reported) {
      emit({ one, loss: { reason: EComposerFocusLossReason.Unmount, relatedTarget: null } })
    }
  }
}
