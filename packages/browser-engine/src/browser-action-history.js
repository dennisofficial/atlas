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

const moveOf = async ({ page, action }) => {
  if (action === EHistoryAction.Reload) {
    page.reload()
    return
  }
  const moved = action === EHistoryAction.Back ? await page.goBack() : await page.goForward()
  if (moved !== true) throw new BrowserActionError(noHistory(action))
}

export const historyAction = async ({ page, input, signal }) => {
  throwIfCancelled(signal)
  const action = input?.action
  if (!KNOWN.has(action)) throw new BrowserActionError('That browser action is not supported')
  if (destroyedOf(page)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  const watch = navigationWatch({ page })
  try {
    await moveOf({ page, action })
    const started = await watch.within({ ms: START_MS, signal })
    if (started) await waitForStopLoading({ page, signal, capMs: LOAD_CAP_MS })
    throwIfCancelled(signal)
    if (destroyedOf(page)) {
      throw new BrowserActionError('The browser tab is no longer available')
    }
    return { message: await newDocumentOf({ page, signal }) }
  } finally {
    watch.release()
  }
}
