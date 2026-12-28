import { OAuthError } from './errors'
import { sleep } from './gateway-timing'
import { SsrfRejectedError } from './ssrf'

const RETRY_DELAYS_MS = [250, 1_000] as const

export const LAST_RETRY_START_MS = 15_000

const mayHaveRotated = (error: unknown): boolean => {
  if (error instanceof SsrfRejectedError) return false
  if (!(error instanceof OAuthError)) return true
  return error.code === undefined && (error.status === undefined || error.status >= 500)
}

export const repeatedWhileReplyIsLost = async <T>(refresh: () => Promise<T>): Promise<T> => {
  const startedAt = performance.now()
  for (const delayMs of RETRY_DELAYS_MS) {
    try {
      return await refresh()
    } catch (error) {
      const nextStartMs = performance.now() - startedAt + delayMs
      if (!mayHaveRotated(error) || nextStartMs > LAST_RETRY_START_MS) throw error
      await sleep(delayMs)
    }
  }
  return await refresh()
}
