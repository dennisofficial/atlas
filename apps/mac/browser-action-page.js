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

export const cssSizeOf = async (webContents) => {
  const size = await webContents.executeJavaScript(
    '({ width: window.innerWidth, height: window.innerHeight })',
    true,
  )
  const width = Number(size?.width)
  const height = Number(size?.height)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new BrowserActionError('The page has no visible viewport')
  }
  return { width: Math.floor(width), height: Math.floor(height) }
}

export const createGuard = ({ webContents, signal }) => {
  let navigated = false
  const onNavigate = (event, url, isInPlace, isMainFrame) => {
    if (isMainFrame === false || isInPlace === true) return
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
