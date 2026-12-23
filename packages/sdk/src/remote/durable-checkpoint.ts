import type { SinkCheckpoint } from './durable-start'

/** The acknowledged cursor the sink still owes its checkpoint, written in order and retried. */
export type CheckpointWriter = {
  remember(cursor: number): void
  write(): Promise<void>
  pending(): number | undefined
  failure(): unknown
}

/**
 * Keep the highest acknowledged cursor until it is saved. A write failure stays pending, so the next
 * `write` retries it, and `failure` reports the last error until a write succeeds.
 */
export const checkpointWriterOf = (checkpoint: SinkCheckpoint | undefined): CheckpointWriter => {
  let pending: number | undefined
  let failure: unknown
  let writing: Promise<void> | null = null

  const drain = async (target: SinkCheckpoint): Promise<void> => {
    try {
      while (pending !== undefined) {
        const value = pending
        await target.write(value)
        if (pending === value) pending = undefined
      }
      failure = undefined
    } catch (error) {
      failure = error
      throw error
    }
  }

  const write = (): Promise<void> => {
    if (checkpoint === undefined || pending === undefined) return writing ?? Promise.resolve()
    if (writing !== null) return writing
    const current: Promise<void> = drain(checkpoint).finally(() => {
      if (writing === current) writing = null
    })
    writing = current
    return current
  }

  return {
    remember: (cursor) => {
      if (checkpoint === undefined) return
      if (pending === undefined || cursor > pending) pending = cursor
      void write().catch(() => undefined)
    },
    write,
    pending: () => pending,
    failure: () => failure,
  }
}
