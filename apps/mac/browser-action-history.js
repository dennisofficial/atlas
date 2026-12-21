import { BrowserActionError, destroyedOf, throwIfCancelled } from './browser-action-page.js'
import { navigationWatch, newDocumentOf, waitForStopLoading } from './browser-action-settle.js'

const LOAD_CAP_MS = 15_000

const START_MS = 3000

export const EHistoryAction = Object.freeze({
  Back: 'back',
  Forward: 'forward',
  Reload: 'reload',
})

const KNOWN = new Set([EHistoryAction.Back, EHistoryAction.Forward, EHistoryAction.Reload])

const noHistory = (action) =>
  action === EHistoryAction.Back
    ? 'There is no page to go back to.'
    : 'There is no page to go forward to.'

const moveOf = ({ webContents, action }) => {
  const history = webContents.navigationHistory
  if (action === EHistoryAction.Back) {
    if (history === undefined || history.canGoBack() !== true)
      throw new BrowserActionError(noHistory(action))
    history.goBack()
    return
  }
  if (action === EHistoryAction.Forward) {
    if (history === undefined || history.canGoForward() !== true)
      throw new BrowserActionError(noHistory(action))
    history.goForward()
    return
  }
  webContents.reload()
}

export const historyAction = async ({ webContents, input, signal }) => {
  throwIfCancelled(signal)
  const action = input?.action
  if (!KNOWN.has(action)) throw new BrowserActionError('That browser action is not supported')
  if (destroyedOf(webContents)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  const watch = navigationWatch({ webContents })
  try {
    moveOf({ webContents, action })
    const started = await watch.within({ ms: START_MS, signal })
    if (started) await waitForStopLoading({ webContents, signal, capMs: LOAD_CAP_MS })
    throwIfCancelled(signal)
    if (destroyedOf(webContents)) {
      throw new BrowserActionError('The browser tab is no longer available')
    }
    return { message: await newDocumentOf({ webContents, signal }) }
  } finally {
    watch.release()
  }
}
