import { hasUnconsumedArchiveStop } from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import { readInboxPages } from './held-inbox'
import type { HeldSessionDeps } from './held-session-deps'

const abortableDelay = (args: {
  ms: number
  signal: AbortSignal
  timers: HeldSessionDeps['timers']
}): Promise<void> =>
  new Promise<void>((resolve) => {
    if (args.signal.aborted) return resolve()
    let timer: unknown
    const done = (): void => {
      args.timers.clearTimeout(timer)
      args.signal.removeEventListener('abort', done)
      resolve()
    }
    timer = args.timers.setTimeout(done, args.ms)
    args.signal.addEventListener('abort', done, { once: true })
  })

export const archiveStopPendingOf = async (args: {
  deps: HeldSessionDeps
  sessionId: string
  stopped: () => boolean
  signal: AbortSignal
  timers: HeldSessionDeps['timers']
}): Promise<boolean> => {
  let failures = 0
  for (;;) {
    if (args.stopped()) return false
    try {
      const entries = await readInboxPages({
        plane: args.deps.plane,
        sessionId: args.sessionId,
        forThread: null,
      })
      return hasUnconsumedArchiveStop(entries)
    } catch (error) {
      if (args.stopped()) return false
      failures += 1
      args.deps.log?.warn({
        source: 'holder.archive',
        message: `reading ${args.sessionId} to find an archive stop failed`,
        ...logFieldsOf({ error }),
      })
      const ms = Math.min(250 * 2 ** (failures - 1), 5_000)
      await abortableDelay({ ms, signal: args.signal, timers: args.timers })
    }
  }
}
