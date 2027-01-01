import { BrowserActionError } from './browser-action-page.js'

export const WORLD_TIMEOUT_MS = 5000

const cancel = () => new BrowserActionError('Cancelled')

const timeoutError = () => new BrowserActionError('The page did not answer in time')

const scriptError = () => new BrowserActionError('The page could not be read')

const readViewport = () => ({ width: window.innerWidth, height: window.innerHeight })

const raceOf = ({ promise, signal, timeoutMs }) =>
  new Promise((resolve, reject) => {
    let settled = false
    const finish = (settle, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', onAbort)
      settle(value)
    }
    const onAbort = () => finish(reject, cancel())
    const timer = setTimeout(() => finish(reject, timeoutError()), timeoutMs)
    if (signal?.aborted === true) {
      finish(reject, cancel())
      return
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
    Promise.resolve(promise).then(
      (value) => finish(resolve, value),
      (error) => finish(reject, error instanceof BrowserActionError ? error : scriptError()),
    )
  })

export const runInWorld = async ({ page, fn, args = [], signal }) => {
  const code = `globalThis.atlasPageCall = ${JSON.stringify(fn.name)};(${fn.toString()}).apply(null, ${JSON.stringify(args)})`
  let run
  try {
    run = page.evaluate(code)
  } catch {
    throw scriptError()
  }
  const value = await raceOf({ promise: run, signal, timeoutMs: WORLD_TIMEOUT_MS })
  return value ?? null
}

export const viewportOf = async ({ page, signal }) => {
  const size = await runInWorld({ page, fn: readViewport, signal })
  const width = Number(size?.width)
  const height = Number(size?.height)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new BrowserActionError('The page has no visible viewport')
  }
  return { width: Math.floor(width), height: Math.floor(height) }
}
