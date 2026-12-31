import type { MacReturnWait } from './port'
import type { MacLinkRelay } from './relay'

export const awaitMacReturn = async ({
  userId,
  waitMs,
  signal,
  relay,
  timers,
}: MacReturnWait & {
  userId: string
  relay: MacLinkRelay
  timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>
}): Promise<boolean> => {
  if (signal.aborted || !(await relay.seenRecently(userId))) return false
  const ended = Promise.withResolvers<void>()
  const handleEnd = (): void => ended.resolve()
  const present = async (): Promise<boolean> => (await relay.presence(userId)) !== undefined
  const stop = await relay.onReturn(userId, handleEnd)
  const timer = timers.setTimeout(handleEnd, waitMs)
  signal.addEventListener('abort', handleEnd, { once: true })
  try {
    if (!signal.aborted && !(await present())) await ended.promise
    return await present()
  } finally {
    timers.clearTimeout(timer)
    signal.removeEventListener('abort', handleEnd)
    await stop()
  }
}
