import { SandboxUnavailableError } from '@dltech/atlas-host'

export const DAEMON_READY_DEADLINE_MS = 2 * 60_000

export const DAEMON_READY_DEADLINE_MESSAGE =
  'Agent37 started the pod, but the Atlas daemon in it did not answer within 2 minutes'

export const abortedWake = (args: {
  signal: AbortSignal
  detail?: (() => string) | undefined
}): Promise<never> =>
  new Promise((_, reject) => {
    const fail = (): void =>
      reject(
        new SandboxUnavailableError(
          `waking the sandbox was cancelled${
            args.detail === undefined ? '' : ` (${args.detail()})`
          }`,
        ),
      )
    if (args.signal.aborted) fail()
    else args.signal.addEventListener('abort', fail, { once: true })
  })

export const withinDeadline = async <T>(args: {
  work: Promise<T>
  ms: number
  onDeadline: () => Error
}): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(args.onDeadline()), args.ms)
    timer.unref?.()
  })
  expired.catch(() => undefined)
  try {
    return await Promise.race([args.work, expired])
  } finally {
    clearTimeout(timer)
  }
}
