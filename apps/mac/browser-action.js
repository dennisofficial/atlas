import {
  DIALOG_EXEMPT,
  DialogOpenError,
  answerDialogAction,
  dialogGuardOf,
  dialogLineOf,
  openDialogOf,
} from './browser-action-dialog.js'
import { evalAction } from './browser-action-eval.js'
import { consoleAction, networkAction } from './browser-action-log.js'
import { observeReportOf, observeStartOf } from './browser-action-observe.js'
import { withLocatorRef } from './browser-action-locator.js'
import { openAction } from './browser-action-open.js'
import { readAction } from './browser-action-read.js'
import {
  BrowserActionError,
  destroyedOf,
  hostOf,
  raceAbort,
  throwIfCancelled,
} from './browser-action-page.js'
import { screenshotOf } from './browser-action-shot.js'
import { withLines } from './browser-action-settle.js'
import { eventLogOf } from './browser-cdp-events.js'
import { oneLine } from './browser-line.js'
import { pageOf } from './browser-page.js'
import { WAIT_DEFAULT_MS } from './browser-action-wait.js'
import {
  clickAction,
  closeAction,
  dragAction,
  fillAction,
  historyStep,
  hoverAction,
  navigateAction,
  pressAction,
  safeUrlOf,
  scrollAction,
  selectAction,
  typeAction,
  uploadStep,
  waitStep,
} from './browser-action-steps.js'
import { snapshotOf } from './browser-snapshot.js'

export const EBrowserAction = Object.freeze({
  Tabs: 'tabs',
  Open: 'open',
  Snapshot: 'snapshot',
  Inspect: 'inspect',
  Read: 'read',
  Screenshot: 'screenshot',
  Navigate: 'navigate',
  Click: 'click',
  Hover: 'hover',
  Fill: 'fill',
  Type: 'type',
  Select: 'select',
  Press: 'press',
  Scroll: 'scroll',
  Back: 'back',
  Forward: 'forward',
  Reload: 'reload',
  Close: 'close',
  Wait: 'wait',
  Eval: 'eval',
  Console: 'console',
  Network: 'network',
  Dialog: 'dialog',
  Upload: 'upload',
  Drag: 'drag',
  Batch: 'batch',
})

const OBSERVED = new Set([
  EBrowserAction.Click,
  EBrowserAction.Fill,
  EBrowserAction.Type,
  EBrowserAction.Select,
  EBrowserAction.Press,
  EBrowserAction.Drag,
  EBrowserAction.Navigate,
  EBrowserAction.Back,
  EBrowserAction.Forward,
  EBrowserAction.Reload,
  EBrowserAction.Wait,
  EBrowserAction.Upload,
])

const ALERT_CAP = 240

const successOf = ({ page, message, jpeg }) => {
  const result = { ok: true, message }
  const host = hostOf(safeUrlOf(page))
  if (host !== '') result.host = host
  if (typeof jpeg === 'string' && jpeg !== '') result.jpeg = jpeg
  return result
}

const alertLinesOf = (messages) =>
  messages.map((message) => {
    const text = oneLine(message.length > ALERT_CAP ? `${message.slice(0, ALERT_CAP)}…` : message)
    return `An alert said: "${text}"`
  })

const clampedInputOf = ({ input, budgetMs }) => {
  if (input?.action !== EBrowserAction.Wait) return input
  if (!Number.isFinite(budgetMs)) return input
  const asked = Number(input.timeoutMs)
  const timeout = Math.min(Number.isFinite(asked) && asked > 0 ? asked : WAIT_DEFAULT_MS, budgetMs)
  return { ...input, timeoutMs: Math.max(1, Math.floor(timeout)) }
}

const performOf = async (args) => {
  const { page, input, signal, files, closeTab } = args
  switch (input?.action) {
    case EBrowserAction.Tabs:
      throw new BrowserActionError('Tabs is resolved by the bridge')
    case EBrowserAction.Batch:
      throw new BrowserActionError('Batch is resolved by the bridge')
    case EBrowserAction.Snapshot:
    case EBrowserAction.Inspect:
      return snapshotOf({ page, input, signal })
    case EBrowserAction.Read:
      return readAction({ page, input, signal })
    case EBrowserAction.Screenshot:
      return screenshotOf({ page, signal })
    case EBrowserAction.Navigate:
      return navigateAction(args)
    case EBrowserAction.Open:
      return openAction({ page, signal })
    case EBrowserAction.Click:
      return clickAction(args)
    case EBrowserAction.Hover:
      return hoverAction(args)
    case EBrowserAction.Fill:
      return fillAction(args)
    case EBrowserAction.Type:
      return typeAction(args)
    case EBrowserAction.Select:
      return selectAction(args)
    case EBrowserAction.Press:
      return pressAction(args)
    case EBrowserAction.Scroll:
      return scrollAction(args)
    case EBrowserAction.Drag:
      return dragAction(args)
    case EBrowserAction.Back:
    case EBrowserAction.Forward:
    case EBrowserAction.Reload:
      return historyStep(args)
    case EBrowserAction.Close:
      return closeAction({ page, closeTab })
    case EBrowserAction.Wait:
      return waitStep(args)
    case EBrowserAction.Eval:
      return evalAction({ page, input, signal })
    case EBrowserAction.Console:
      return consoleAction({ page, input })
    case EBrowserAction.Network:
      return networkAction({ page, input })
    case EBrowserAction.Dialog:
      return { message: await answerDialogAction({ page, input }) }
    case EBrowserAction.Upload:
      return uploadStep({ ...args, files })
    default:
      throw new BrowserActionError('That browser action is not supported')
  }
}

const combinedOf = ({ signal, controller }) =>
  signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal])

export const runPageAction = async ({
  page,
  input,
  signal,
  onPointer,
  animate,
  files,
  closeTab,
  budgetMs,
} = {}) => {
  if (destroyedOf(page)) {
    return { ok: false, message: 'The browser tab is not available' }
  }
  if (signal?.aborted === true) return { ok: false, message: 'Cancelled' }
  const action = input?.action
  const log = eventLogOf({ page })
  const guard = await dialogGuardOf({ page })
  const controller = new AbortController()
  const combined = combinedOf({ signal, controller })
  try {
    throwIfCancelled(combined)
    const open = openDialogOf({ page })
    if (open !== undefined && !DIALOG_EXEMPT.has(action)) {
      return { ok: false, message: dialogLineOf(open) }
    }
    const observe = OBSERVED.has(action) ? observeStartOf({ page }) : undefined
    const beforeAlertLines = alertLinesOf(log.takeAlerts())
    const resolved = await withLocatorRef({ page, input, signal: combined })
    let outcome
    try {
      const raced = await raceAbort({
        promise: guard.race(
          performOf({
            page,
            input: clampedInputOf({ input: resolved, budgetMs }),
            signal: combined,
            onPointer,
            animate,
            files,
            closeTab,
            budgetMs,
          }),
        ),
        signal: combined,
      })
      if (raced.cancelled === true) {
        controller.abort()
        return { ok: false, message: 'Cancelled' }
      }
      outcome = raced.value
    } catch (error) {
      if (error instanceof DialogOpenError) {
        controller.abort()
        return { ok: false, message: error.line }
      }
      throw error
    }
    throwIfCancelled(combined)
    const payload = typeof outcome === 'string' ? { message: outcome } : outcome
    const alertLines = [...beforeAlertLines, ...alertLinesOf(log.takeAlerts())]
    const observeLines = observeReportOf({ page, observe, dialogLines: alertLines })
    const message = withLines({ message: payload.message, lines: observeLines })
    return {
      ...successOf({ page, ...payload, message }),
      ...(observeLines.length > 0 ? { observeLines } : {}),
    }
  } catch (error) {
    if (error instanceof BrowserActionError) return { ok: false, message: error.message }
    return { ok: false, message: 'The browser action failed' }
  } finally {
    guard.release()
  }
}

export const runBrowserAction = ({ webContents, ...request } = {}) =>
  runPageAction({ ...request, page: pageOf(webContents) })
