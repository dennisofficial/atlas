import { BrowserActionError, destroyedOf, throwIfCancelled } from './browser-action-page.js'
import { newDocumentOf, waitForStopLoading } from './browser-action-settle.js'

const LOAD_CAP_MS = 30_000

const STILL_LOADING = '(The page is still loading.)'

export const openAction = async ({ webContents, signal }) => {
  throwIfCancelled(signal)
  if (destroyedOf(webContents)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  const stillLoading = await waitForStopLoading({ webContents, signal, capMs: LOAD_CAP_MS })
  throwIfCancelled(signal)
  const report = await newDocumentOf({ webContents, signal })
  return { message: stillLoading ? `${report}\n${STILL_LOADING}` : report }
}
