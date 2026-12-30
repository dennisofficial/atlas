import {
  BrowserActionError,
  destroyedOf,
  httpUrlOf,
  throwIfCancelled,
} from './browser-action-page.js'
import { isShownWithoutFinish } from './pane-load.js'

const LOAD_TIMEOUT_MS = 30_000

export const navigateTo = async ({ webContents, input, signal }) => {
  const url = httpUrlOf(input?.url)
  throwIfCancelled(signal)
  if (destroyedOf(webContents)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  let started = false
  let replaced = false
  const handleStart = (details) => {
    if (!details.isMainFrame || details.isSameDocument) return
    if (started || details.url !== url) replaced = true
    started = true
  }
  let committed = false
  const handleCommit = () => {
    committed = true
  }
  webContents.on('did-start-navigation', handleStart)
  webContents.on('did-navigate', handleCommit)
  let timer
  let onAbort
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(
      () => reject(new BrowserActionError('The page did not finish loading')),
      LOAD_TIMEOUT_MS,
    )
  })
  const aborted = new Promise((resolve, reject) => {
    onAbort = () => reject(new BrowserActionError('Cancelled'))
    if (signal?.aborted === true) {
      onAbort()
      return
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
  try {
    await Promise.race([webContents.loadURL(url), timeout, aborted])
  } catch (error) {
    if (error instanceof BrowserActionError) {
      if (!replaced && !destroyedOf(webContents)) webContents.stop()
      throw error
    }
    if (!isShownWithoutFinish({ error, committed })) {
      throw new BrowserActionError('The page could not be loaded')
    }
  } finally {
    clearTimeout(timer)
    webContents.removeListener('did-start-navigation', handleStart)
    webContents.removeListener('did-navigate', handleCommit)
    signal?.removeEventListener?.('abort', onAbort)
  }
  if (destroyedOf(webContents)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  return 'Page loaded'
}
