import { BrowserActionError, destroyedOf, throwIfCancelled } from './browser-action-page.js'
import { newDocumentOf, waitForStopLoading } from './browser-action-settle.js'

const LOAD_CAP_MS = 30_000

const STILL_LOADING = '(The page is still loading.)'

export const openAction = async ({ page, signal }) => {
  throwIfCancelled(signal)
  if (destroyedOf(page)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  const stillLoading = await waitForStopLoading({ page, signal, capMs: LOAD_CAP_MS })
  throwIfCancelled(signal)
  const report = await newDocumentOf({ page, signal })
  return { message: stillLoading ? `${report}\n${STILL_LOADING}` : report }
}
