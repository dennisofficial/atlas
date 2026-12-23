import type { DurableEventSinkOptions } from './durable-options'
import { acceptedOf, headersOf } from './post'
import type { RemoteBatch } from './types'

export type PosterDeps = {
  options: DurableEventSinkOptions
  doFetch: NonNullable<DurableEventSinkOptions['fetch']>
  retryDelayMs: number
  maxRetryDelayMs: number
  wait: (ms: number) => Promise<void>
  stopped: () => boolean
  failed: () => void
}

/** Post one batch, retrying with a capped backoff until the receiver accepts it or the sink stops. */
export const posterOf = (deps: PosterDeps) => {
  const post = async (batch: RemoteBatch): Promise<boolean> => {
    for (let attempt = 0; ; attempt += 1) {
      if (deps.stopped()) return false
      try {
        const response = await deps.doFetch(deps.options.url, {
          method: 'POST',
          headers: await headersOf(deps.options),
          body: JSON.stringify(batch),
        })
        if (await acceptedOf(response)) return true
      } catch {}
      deps.failed()
      await deps.wait(Math.min(deps.retryDelayMs * 2 ** attempt, deps.maxRetryDelayMs))
    }
  }
  const postOnce = async (batch: RemoteBatch): Promise<boolean> => {
    if (deps.stopped()) return false
    try {
      const response = await deps.doFetch(deps.options.url, {
        method: 'POST',
        headers: await headersOf(deps.options),
        body: JSON.stringify(batch),
      })
      return response.ok
    } catch {
      return false
    }
  }
  return { post, postOnce }
}
