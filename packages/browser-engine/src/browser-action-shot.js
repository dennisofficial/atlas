import { BrowserActionError, createGuard, delay, throwIfCancelled } from './browser-action-page.js'
import { viewportOf } from './browser-action-world.js'

const JPEG_QUALITY = 80
const MAX_JPEG_BYTES = 5 * 1024 * 1024
const CAPTURE_ATTEMPTS = 2
const CAPTURE_RETRY_MS = 60
const CAPTURE_TIMEOUT_MS = 2000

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

const grabOf = async ({ page, size }) => {
  const wanted = { width: size.width, height: size.height, quality: JPEG_QUALITY }
  try {
    return await withinOf({
      promise: page.capture({ ...wanted, keepHidden: true }),
      ms: CAPTURE_TIMEOUT_MS,
    })
  } catch {
    return await withinOf({
      promise: page.capture({ ...wanted, keepHidden: false }),
      ms: CAPTURE_TIMEOUT_MS,
    })
  }
}

const captureOf = async ({ page, size, signal }) => {
  for (let attempt = 0; attempt < CAPTURE_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await delay(CAPTURE_RETRY_MS, signal)
    throwIfCancelled(signal)
    let bytes
    try {
      bytes = await grabOf({ page, size })
    } catch {
      bytes = undefined
    }
    if (bytes === undefined || bytes.length === 0) continue
    return bytes
  }
  throw new BrowserActionError('The page could not be captured')
}

export const screenshotOf = async ({ page, signal }) => {
  const guard = createGuard({ page, signal })
  try {
    guard.check()
    const size = await viewportOf({ page, signal })
    guard.check()
    const bytes = await captureOf({ page, size, signal })
    guard.check()
    throwIfCancelled(signal)
    if (bytes.length > MAX_JPEG_BYTES)
      throw new BrowserActionError('The screenshot is too large. Reduce the browser viewport.')
    const jpeg = bytes.toString('base64')
    return { message: `Captured ${size.width}x${size.height} viewport`, jpeg }
  } finally {
    guard.release()
  }
}
