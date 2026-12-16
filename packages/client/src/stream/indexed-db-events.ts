import type { RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { IdbObjectStore } from './indexed-db-types'

export type LogRow = { sessionId: string; seq: number; event: RecordEvent }

export const rowsOf = (value: unknown): readonly LogRow[] => {
  if (!Array.isArray(value)) return []
  return value.filter(
    (row): row is LogRow =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as LogRow).sessionId === 'string' &&
      typeof (row as LogRow).seq === 'number',
  )
}

export const eventsOf = (
  rows: readonly LogRow[],
  schema: z.ZodType<RecordEvent>,
): readonly RecordEvent[] =>
  rows.flatMap((row) => (schema.safeParse(row.event).success ? [row.event] : []))

export const readEventCursor = async (args: {
  store: IdbObjectStore
  range: unknown
  count: number
  direction: 'next' | 'prev'
  schema: z.ZodType<RecordEvent>
}): Promise<readonly RecordEvent[]> => {
  const rows: LogRow[] = []
  const request = args.store.openCursor(args.range, args.direction)
  await new Promise<void>((resolve, reject) => {
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor === null || rows.length >= args.count) {
        resolve()
        return
      }
      const [row] = rowsOf([cursor.value])
      if (row !== undefined) rows.push(row)
      cursor.continue()
    }
    request.onerror = () => reject(request.error)
  })
  return args.direction === 'prev'
    ? eventsOf(
        [...rows].sort((a, b) => a.seq - b.seq),
        args.schema,
      )
    : eventsOf(rows, args.schema)
}
