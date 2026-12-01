import type { PluginViewFold, RecordEvent } from '@dltech/atlas-core'

import { SESSION_LOG_STRUCTURE_VERSION, type SessionLog } from './session-log'
import { clientViewKeyOf } from './session-view-key'
import type { SessionCursor, SessionWindow } from './session-window'
import type { CacheHealth, WriteFailureTally } from './stream-ports'

export type SessionLogWriter = {
  append(args: { events: readonly RecordEvent[]; head: SessionCursor }): void
  save(window: SessionWindow): void
  drop(): void
  takeHealth(): Pick<CacheHealth, 'writeFailures' | 'degraded'>
}

const isQuotaError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'QuotaExceededError'

export const createSessionLogWriter = (args: {
  log: SessionLog
  sessionId: string
  writeFailures?: WriteFailureTally | undefined
  views?: readonly PluginViewFold[] | undefined
}): SessionLogWriter => {
  const { log, sessionId } = args
  const failures = args.writeFailures ?? { count: 0 }
  let degraded = false
  let chain: Promise<void> = Promise.resolve()

  const evictOthers = async (): Promise<void> => {
    const held = await log.listSessions().catch(() => [] as readonly string[])
    await Promise.all(
      held
        .filter((id) => id !== sessionId)
        .map((id) => log.deleteSession(id).catch(() => undefined)),
    )
  }

  const attempt = async (run: () => Promise<unknown>): Promise<void> => {
    if (degraded) return
    const failure = await run().then(
      () => undefined,
      (error: unknown) => ({ error }),
    )
    if (failure === undefined) return
    failures.count += 1
    if (isQuotaError(failure.error)) await evictOthers()
    await run().catch(() => {
      failures.count += 1
      degraded = true
    })
  }

  const enqueue = (run: () => Promise<unknown>): void => {
    chain = chain.then(() => attempt(run))
  }

  return {
    takeHealth: () => {
      const health = { writeFailures: failures.count, degraded }
      failures.count = 0
      return health
    },
    append: ({ events, head }) => enqueue(() => log.appendPage({ sessionId, events, head })),
    save: (window) => {
      const {
        cursor,
        visibility,
        pending,
        view,
        failureMessage,
        durable,
        commandLog,
        quickStops,
        foldedThrough,
      } = window
      if (cursor === undefined) return
      enqueue(() =>
        log.saveSnapshot({
          sessionId,
          snapshot: {
            version: SESSION_LOG_STRUCTURE_VERSION,
            cursor,
            visibility,
            pending,
            view,
            viewKey: clientViewKeyOf(args.views),
            failureMessage,
            durable,
            commandLog,
            quickStops,
            throughSeq: cursor.seq,
            foldedThrough,
          },
        }),
      )
    },
    drop: () => {
      chain = chain.then(() => log.deleteSession(sessionId).catch(() => undefined))
    },
  }
}
