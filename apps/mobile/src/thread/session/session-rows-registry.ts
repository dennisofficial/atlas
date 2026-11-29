import { streamSessionRowSchema, type StreamSessionRow } from '@dltech/atlas-protocol'
import { z } from 'zod'

import type { SyncKv } from '../../storage/sync-kv'
import { trailingWriterOf, type WriterTimers } from '../../storage/trailing-writer'
import { warmCacheOf } from '../../storage/warm-cache'

export const WARM_ROWS_WRITE_DELAY_MS = 1000

const rowsSchema = z.array(streamSessionRowSchema)

export type WarmSessionRows = {
  read: () => readonly StreamSessionRow[] | undefined
  write: (rows: readonly StreamSessionRow[]) => void
  flush: () => void
}

type Entry = { warm: WarmSessionRows; cancel: () => void }

export const sessionRowsRegistryOf = ({
  kv,
  timers,
}: {
  kv: () => SyncKv
  timers?: WriterTimers
}) => {
  const entries = new Map<string, Entry>()

  const entryOf = (userId: string): Entry => {
    const cache = warmCacheOf({ kv: kv(), key: `session-rows:${userId}`, schema: rowsSchema })
    const writer = trailingWriterOf<readonly StreamSessionRow[]>({
      delayMs: WARM_ROWS_WRITE_DELAY_MS,
      write: (rows) => cache.write([...rows]),
      ...(timers === undefined ? {} : { timers }),
    })
    let held: { rows: readonly StreamSessionRow[] | undefined } | undefined
    const warm: WarmSessionRows = {
      read: () => {
        held ??= { rows: cache.read() }
        return held.rows
      },
      write: (rows) => {
        held = { rows }
        writer.push(rows)
      },
      flush: writer.flush,
    }
    return { warm, cancel: writer.cancel }
  }

  return {
    of: (userId: string | undefined): WarmSessionRows | undefined => {
      if (userId === undefined) return undefined
      const existing = entries.get(userId)
      if (existing !== undefined) return existing.warm
      const created = entryOf(userId)
      entries.set(userId, created)
      return created.warm
    },
    reset: () => {
      for (const entry of entries.values()) entry.cancel()
      entries.clear()
    },
  }
}
