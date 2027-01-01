import type { MacReturnWait } from './port'
import type { MacLinkRelay } from './relay'

type Presence = {
  userId: string
  relay: MacLinkRelay
  timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>
}

const isPresent = async ({ userId, relay }: Presence): Promise<boolean> =>
  (await relay.presence(userId)) !== undefined

const awaitMacReturn = async (args: Presence & MacReturnWait): Promise<boolean> => {
  const { userId, waitMs, signal, relay, timers } = args
  if (signal.aborted || !(await relay.seenRecently(userId))) return false
  const ended = Promise.withResolvers<void>()
  const handleEnd = (): void => ended.resolve()
  const stop = await relay.onReturn(userId, handleEnd)
  const timer = timers.setTimeout(handleEnd, waitMs)
  signal.addEventListener('abort', handleEnd, { once: true })
  try {
    if (!signal.aborted && !(await isPresent(args))) await ended.promise
    return await isPresent(args)
  } finally {
    timers.clearTimeout(timer)
    signal.removeEventListener('abort', handleEnd)
    await stop()
  }
}

export const macOnline = async ({
  wait,
  handleError,
  ...presence
}: Presence & {
  wait: MacReturnWait | undefined
  handleError: (error: unknown) => void
}): Promise<boolean> => {
  if (await isPresent(presence)) return true
  if (wait === undefined) return false
  return await awaitMacReturn({ ...presence, ...wait }).catch((error: unknown) => {
    handleError(error)
    return false
  })
}
