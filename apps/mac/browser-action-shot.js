import { BrowserActionError, createGuard, delay, throwIfCancelled } from './browser-action-page.js'
import { viewportOf } from './browser-action-world.js'

const JPEG_QUALITY = 80
const MAX_JPEG_BYTES = 5 * 1024 * 1024
const CAPTURE_ATTEMPTS = 2
const CAPTURE_RETRY_MS = 60
const CAPTURE_TIMEOUT_MS = 2000

const STAY = { stayHidden: true, stayAwake: true }

const TIMEOUT_MESSAGE = 'The page could not be captured'

const withinOf = ({ promise, ms }) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new BrowserActionError(TIMEOUT_MESSAGE)), ms)
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })

const grabOf = async (webContents) => {
  try {
    return await withinOf({
      promise: webContents.capturePage(undefined, STAY),
      ms: CAPTURE_TIMEOUT_MS,
    })
  } catch {
    return await withinOf({ promise: webContents.capturePage(), ms: CAPTURE_TIMEOUT_MS })
  }
}

const captureOf = async ({ webContents, signal }) => {
  for (let attempt = 0; attempt < CAPTURE_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await delay(CAPTURE_RETRY_MS, signal)
    throwIfCancelled(signal)
    let image
    try {
      image = await grabOf(webContents)
    } catch {
      image = undefined
    }
    if (image === undefined || image === null || image.isEmpty?.() === true) continue
    if (image.getSize().width <= 0) continue
    return image
  }
  throw new BrowserActionError('The page could not be captured')
}

export const screenshotOf = async ({ webContents, signal }) => {
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    const size = await viewportOf({ webContents, signal })
    guard.check()
    const image = await captureOf({ webContents, signal })
    guard.check()
    throwIfCancelled(signal)
    const captured = image.getSize()
    const scaled =
      captured.width === size.width && captured.height === size.height
        ? image
        : image.resize({ width: size.width, height: size.height })
    const bytes = scaled.toJPEG(JPEG_QUALITY)
    if (bytes.length > MAX_JPEG_BYTES)
      throw new BrowserActionError('The screenshot is too large. Reduce the browser viewport.')
    const jpeg = bytes.toString('base64')
    return { message: `Captured ${size.width}x${size.height} viewport`, jpeg }
  } finally {
    guard.release()
  }
}
