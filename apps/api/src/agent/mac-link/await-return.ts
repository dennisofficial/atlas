import type { MacReturnWait } from './port'
import type { MacLinkRelay } from './relay'

export const awaitMacReturn = async (
  args: MacReturnWait & {
    userId: string
    deviceId: string | undefined
    isBack: () => Promise<boolean>
    relay: MacLinkRelay
    timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>
    handleError: (error: unknown) => void
  },
): Promise<void> => {
  const { userId, deviceId, waitMs, signal, relay, timers, isBack, handleError } = args
  if (signal.aborted || (await isBack())) return
  if (!(await relay.seenRecently({ userId, deviceId }))) return
  const ended = Promise.withResolvers<void>()
  const handleEnd = (): void => ended.resolve()
  const handleReturn = (): void => {
    isBack()
      .then((back) => {
        if (back) ended.resolve()
      })
      .catch(handleError)
  }
  const stop = await relay.onReturn(userId, handleReturn)
  const timer = timers.setTimeout(handleEnd, waitMs)
  signal.addEventListener('abort', handleEnd, { once: true })
  try {
    if (!signal.aborted && !(await isBack())) await ended.promise
  } finally {
    timers.clearTimeout(timer)
    signal.removeEventListener('abort', handleEnd)
    await stop()
  }
}
