export class BrowserActionError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BrowserActionError'
  }
}

export const destroyedOf = (webContents) => {
  if (webContents === undefined || webContents === null) return true
  try {
    return webContents.isDestroyed()
  } catch {
    return true
  }
}

export const throwIfCancelled = (signal) => {
  if (signal?.aborted === true) throw new BrowserActionError('Cancelled')
}

export const hostOf = (url) => {
  if (typeof url !== 'string' || url === '') return ''
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.hostname
  } catch {
    return ''
  }
}

export const httpUrlOf = (value) => {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BrowserActionError('A URL is required')
  }
  let parsed
  try {
    parsed = new URL(value.trim())
  } catch {
    throw new BrowserActionError('The URL is not valid')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BrowserActionError('Only HTTP and HTTPS pages can be opened')
  }
  return parsed.href
}

export const delay = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new BrowserActionError('Cancelled'))
      return
    }
    let timer
    const onAbort = () => {
      clearTimeout(timer)
      reject(new BrowserActionError('Cancelled'))
    }
    timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })

export const createGuard = ({ webContents, signal }) => {
  let navigated = false
  const onNavigate = (details, url, isInPlace, isMainFrame) => {
    const mainFrame = typeof details?.isMainFrame === 'boolean' ? details.isMainFrame : isMainFrame
    const sameDocument =
      typeof details?.isSameDocument === 'boolean' ? details.isSameDocument : isInPlace
    if (mainFrame === false || sameDocument === true) return
    navigated = true
  }
  webContents.on?.('did-start-navigation', onNavigate)
  return {
    check: () => {
      throwIfCancelled(signal)
      if (destroyedOf(webContents)) {
        throw new BrowserActionError('The browser tab is no longer available')
      }
      if (navigated) throw new BrowserActionError('The page navigated before the action ran')
    },
    release: () => {
      try {
        webContents.removeListener?.('did-start-navigation', onNavigate)
      } catch {
        return
      }
    },
  }
}
