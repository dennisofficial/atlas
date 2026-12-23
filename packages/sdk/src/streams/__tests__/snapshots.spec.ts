import { describe, expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import { projectorOf, type MessageStart, type ProjectedChunk } from '../../vercel/projector'
import type { UiStreamOptions } from '../../vercel/ui-chunks'
import type { RemoteStoredEvent } from '../../remote/types'
import { assistant, call, chunk, result, user } from '../../vercel/__tests__/resume-fixture'
import {
  matrixOptions,
  matrixRows,
  redactingOptions,
} from '../../vercel/__tests__/resume-matrix-rows'

const wholeOf = (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): { chunks: ProjectedChunk[]; starts: MessageStart[] } => {
  const starts: MessageStart[] = []
  const projector = projectorOf({
    options: args.options,
    onMessageStart: (start) => starts.push(start),
  })
  const chunks: ProjectedChunk[] = []
  for (const row of args.rows) chunks.push(...projector.push(row.event, row.cursor))
  chunks.push(...projector.finish())
  return { chunks, starts }
}

const suffixOf = (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
  start: MessageStart
}): UIMessageChunk[] => {
  const projector = projectorOf({ options: args.options, start: args.start.snapshot })
  const entries: ProjectedChunk[] = []
  for (const row of args.rows) {
    if (row.cursor <= args.start.anchor.rowCursor) continue
    entries.push(...projector.push(row.event, row.cursor))
  }
  entries.push(...projector.finish())
  return entries
    .filter((entry) => entry.position >= args.start.anchor.position)
    .map((entry) => entry.chunk)
}

const beds: Array<[string, readonly RemoteStoredEvent[], UiStreamOptions]> = [
  ['the 40-row matrix', matrixRows, matrixOptions],
  ['the matrix with a redactor', matrixRows, redactingOptions],
  [
    'tool input deltas and reasoning',
    [
      chunk(1, { type: 'tool-input-start', callId: 'c1', name: 'bash' }),
      chunk(2, { type: 'tool-input-delta', callId: 'c1', text: '{"comm' }),
      chunk(3, { type: 'tool-input-delta', callId: 'c1', text: 'and":"ls"}' }),
      chunk(4, { type: 'tool-input-end', callId: 'c1' }),
      assistant(5, 'ran it', 'r1'),
      user(6),
      assistant(7, 'next', 'r2'),
      call(8, 'bash', 'c2', 'r2'),
      result(9, 'bash', 'c2', 'r2'),
    ],
    {
      includeReasoning: true,
      includeToolInputs: true,
      includeToolResults: true,
      includeUserMessages: true,
      redact: (value) => String(value).replaceAll('ls', '[cmd]'),
    },
  ],
]

for (const [name, rows, options] of beds) {
  describe(name, () => {
    test('every snapshot plus the rows after it equals the whole log from its position', () => {
      const whole = wholeOf({ rows, options })
      expect(whole.starts.length).toBeGreaterThan(0)
      for (const start of whole.starts) {
        const expected = whole.chunks
          .filter((entry) => entry.position >= start.anchor.position)
          .map((entry) => entry.chunk)
        expect({
          position: start.anchor.position,
          chunks: suffixOf({ rows, options, start }),
        }).toEqual({ position: start.anchor.position, chunks: expected })
      }
    })

    test('a restored snapshot keeps its message identity and counter', () => {
      const whole = wholeOf({ rows, options })
      const last = whole.starts.at(-1)
      if (last === undefined) throw new Error('no snapshot')
      const projector = projectorOf({ options, start: last.snapshot })
      expect(projector.chunkCount).toBe(last.snapshot.chunkCount)
      expect(projector.rowCursor).toBe(last.snapshot.rowCursor)
    })
  })
}
