import type { SessionLog } from '@dltech/atlas-client/stream'

export type QueuedSessionLog = SessionLog & {
  drain: () => Promise<void>
  stop: () => void
}

export const queuedSessionLog = (log: SessionLog): QueuedSessionLog => {
  let chain: Promise<void> = Promise.resolve()
  let stopped = false

  const run = <T>(args: { operation: () => Promise<T>; fallback: T }): Promise<T> => {
    const pending = chain.then(() => (stopped ? args.fallback : args.operation()))
    chain = pending.then(
      () => undefined,
      () => undefined,
    )
    return pending
  }

  const queued: QueuedSessionLog = {
    appendPage: (args) => run({ operation: () => log.appendPage(args), fallback: undefined }),
    readRange: (args) => run({ operation: () => log.readRange(args), fallback: [] }),
    readTail: (args) => run({ operation: () => log.readTail(args), fallback: [] }),
    readBefore: (args) => run({ operation: () => log.readBefore(args), fallback: [] }),
    loadSnapshot: (sessionId) =>
      run({ operation: () => log.loadSnapshot(sessionId), fallback: undefined }),
    saveSnapshot: (args) => run({ operation: () => log.saveSnapshot(args), fallback: undefined }),
    deleteSession: (sessionId) =>
      run({ operation: () => log.deleteSession(sessionId), fallback: undefined }),
    listSessions: () => run({ operation: () => log.listSessions(), fallback: [] }),
    clear: () => run({ operation: () => log.clear(), fallback: undefined }),
    storeId: () => log.storeId?.() ?? Promise.resolve(undefined),
    drain: () => chain,
    stop: () => {
      stopped = true
    },
  }

  const collect = log.collectArchived?.bind(log)
  if (collect === undefined) return queued
  return {
    ...queued,
    collectArchived: (args) =>
      run({
        operation: () => collect(args),
        fallback: undefined,
      }),
  }
}

const elapsed = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export const closeQueuedLog = async (args: {
  log: QueuedSessionLog
  closeDatabase: () => Promise<void>
  drainTimeoutMs: number
}): Promise<void> => {
  args.log.stop()
  await Promise.race([args.log.drain(), elapsed(args.drainTimeoutMs)])
  await args.closeDatabase().catch(() => undefined)
}
