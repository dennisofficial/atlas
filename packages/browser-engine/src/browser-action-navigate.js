import {
  BrowserActionError,
  destroyedOf,
  httpUrlOf,
  throwIfCancelled,
} from './browser-action-page.js'

const LOAD_TIMEOUT_MS = 30_000

export const navigateTo = async ({ page, input, signal }) => {
  const url = httpUrlOf(input?.url)
  throwIfCancelled(signal)
  if (destroyedOf(page)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  let started = false
  let replaced = false
  const unsubscribe = page.onNavigationStart((navigation) => {
    if (!navigation.isMainFrame || navigation.isSameDocument) return
    if (started || navigation.url !== url) replaced = true
    started = true
  })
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
    await Promise.race([page.load(url), timeout, aborted])
  } catch (error) {
    if (error instanceof BrowserActionError) {
      if (!replaced && !destroyedOf(page)) page.stop()
      throw error
    }
    throw new BrowserActionError('The page could not be loaded')
  } finally {
    clearTimeout(timer)
    unsubscribe()
    signal?.removeEventListener?.('abort', onAbort)
  }
  if (destroyedOf(page)) {
    throw new BrowserActionError('The browser tab is no longer available')
  }
  return 'Page loaded'
}
