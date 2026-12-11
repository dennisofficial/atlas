import type { RetryDeps } from '@dltech/atlas-agent'

const sleepUnlessAborted = (args: { ms: number; signal: AbortSignal }): Promise<void> =>
  new Promise<void>((resolve) => {
    if (args.signal.aborted) {
      resolve()
      return
    }
    const settle = (): void => {
      clearTimeout(timer)
      args.signal.removeEventListener('abort', settle)
      resolve()
    }
    const timer = setTimeout(settle, args.ms)
    args.signal.addEventListener('abort', settle, { once: true })
  })

export const sdkRetry: RetryDeps = {
  now: () => Date.now(),
  jitter: () => Math.random(),
  sleep: sleepUnlessAborted,
}
