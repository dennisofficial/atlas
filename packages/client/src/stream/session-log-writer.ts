import type { PluginViewFold, RecordEvent } from '@dltech/atlas-core'

import { errorNameOf } from './error-name'
import { SESSION_LOG_STRUCTURE_VERSION, higherCursorOf, type SessionLog } from './session-log'
import { clientViewKeyOf } from './session-view-key'
import type { SessionCursor, SessionWindow } from './session-window'
import type { CacheHealth, WriteFailureTally } from './stream-ports'

export type SessionLogWriter = {
  append(args: { events: readonly RecordEvent[]; head?: SessionCursor | undefined }): void
  save(args: { window: SessionWindow; completeFrom: number }): void
  drop(): void
  takeHealth(): Pick<CacheHealth, 'writeFailures' | 'degraded' | 'writeError'>
}

export const createSessionLogWriter = (args: {
  log: SessionLog
  sessionId: string
  writeFailures?: WriteFailureTally | undefined
  views?: readonly PluginViewFold[] | undefined
}): SessionLogWriter => {
  const { log, sessionId } = args
  const failures = args.writeFailures ?? { count: 0 }
  let degraded = false
  let head: SessionCursor | undefined
  let chain: Promise<void> = Promise.resolve()

  const attempt = async (run: () => Promise<unknown>): Promise<void> => {
    if (degraded) return
    const failure = await run().then(
      () => undefined,
      (error: unknown) => ({ error }),
    )
    if (failure === undefined) return
    failures.error ??= errorNameOf(failure.error)
    failures.count += 1
    await run().catch((error: unknown) => {
      failures.error ??= errorNameOf(error)
      failures.count += 1
      degraded = true
    })
  }

  const enqueue = (run: () => Promise<unknown>): void => {
    chain = chain.then(() => attempt(run))
  }

  return {
    takeHealth: () => {
      const health = {
        writeFailures: failures.count,
        degraded,
        ...(failures.error === undefined ? {} : { writeError: failures.error }),
      }
      failures.count = 0
      failures.error = undefined
      return health
    },
    append: (appendArgs) => {
      head = higherCursorOf(head, appendArgs.head)
      const held = head
      enqueue(() => log.appendPage({ sessionId, events: appendArgs.events, head: held }))
    },
    save: ({ window, completeFrom }) => {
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
            completeFrom,
          },
        }),
      )
    },
    drop: () => {
      head = undefined
      enqueue(() => log.deleteSession(sessionId).catch(() => undefined))
    },
  }
}
