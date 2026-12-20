import { describe, expect, test } from 'bun:test'

import { eventSource } from '../../remote/source'
import type { RemoteEvent, RemoteStoredEvent } from '../../remote/types'
import { uiMessageStreamResponse } from '../ui-stream'

type Frame = { id: number; data: Record<string, unknown> }

const rowOf = (seq: number, parts: { type: 'text'; text: string }[]): RemoteEvent =>
  ({
    type: 'assistant-said',
    id: `e${seq}`,
    seq,
    threadId: 't1',
    runId: `r${seq}`,
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    parts,
  }) as RemoteEvent

const stored = (cursor: number, parts: { type: 'text'; text: string }[]): RemoteStoredEvent => ({
  cursor,
  event: rowOf(cursor, parts),
})

const framesOf = (body: string): Frame[] =>
  body
    .split('\n\n')
    .filter((frame) => frame.includes('id: ') && !frame.includes('[DONE]'))
    .map((frame) => ({
      id: Number(/^id: (.+)$/m.exec(frame)?.[1]),
      data: JSON.parse(/^data: (.+)$/m.exec(frame)?.[1] ?? '{}') as Record<string, unknown>,
    }))

const deltasOf = (body: string): string => deltasIn(framesOf(body))

const deltasIn = (frames: readonly Frame[]): string =>
  frames
    .filter((frame) => frame.data['type'] === 'text-delta')
    .map((frame) => String(frame.data['delta']))
    .join('')

const bodyOf = async (args: {
  rows: RemoteStoredEvent[]
  after?: number | undefined
}): Promise<string> => {
  let cursor = args.after ?? 0
  return uiMessageStreamResponse(
    eventSource({
      after: args.after ?? 0,
      stored: args.rows,
      onCursor: (value: number) => {
        cursor = value
      },
    }),
    { sseId: () => cursor },
  ).text()
}

const textOfRow = (row: RemoteStoredEvent): string =>
  (row.event as unknown as { parts: { text: string }[] }).parts.map((part) => part.text).join('')

describe('an SSE frame carries the cursor of the row it draws', () => {
  test('each text frame gets its own row cursor, not the latest one', async () => {
    const rows = [
      stored(7, [{ type: 'text', text: 'first' }]),
      stored(8, [{ type: 'text', text: 'second' }]),
      stored(9, [{ type: 'text', text: 'third' }]),
    ]
    const frames = framesOf(await bodyOf({ rows }))
    const deltas = frames
      .filter((frame) => frame.data['type'] === 'text-delta')
      .map((frame) => [frame.data['delta'], frame.id])
    expect(deltas).toEqual([
      ['first', 7],
      ['second', 8],
      ['third', 9],
    ])
  })

  test('a row opening frame acknowledges only the rows before it', async () => {
    const rows = [stored(7, [{ type: 'text', text: 'not delivered yet' }])]
    const first = framesOf(await bodyOf({ rows }))[0]
    if (first === undefined) throw new Error('no frame')
    expect(first.data['type']).toBe('start')
    expect(first.id).toBe(0)
    const resumed = await bodyOf({
      rows: rows.filter((row) => row.cursor > first.id),
      after: first.id,
    })
    expect(deltasOf(resumed)).toBe('not delivered yet')
  })

  test('a reconnect after every frame gives no gap and no duplicate', async () => {
    const rows = [
      stored(7, [{ type: 'text', text: 'first' }]),
      stored(8, [{ type: 'text', text: 'second' }]),
      stored(9, [{ type: 'text', text: 'third' }]),
    ]
    const frames = framesOf(await bodyOf({ rows }))
    for (const [index, frame] of frames.entries()) {
      const received = deltasIn(frames.slice(0, index + 1))
      const resumed = await bodyOf({
        rows: rows.filter((row) => row.cursor > frame.id),
        after: frame.id,
      })
      expect([index, received + deltasOf(resumed)]).toEqual([index, 'firstsecondthird'])
    }
  })

  test('a finished row is never replayed and a row in flight is not skipped', async () => {
    const rows = [
      stored(7, [
        { type: 'text', text: 'one' },
        { type: 'text', text: 'two' },
      ]),
      stored(8, [{ type: 'text', text: 'three' }]),
    ]
    const frames = framesOf(await bodyOf({ rows }))
    const firstFrameOf = (cursor: number): number =>
      frames.findIndex((frame) => frame.id === cursor)
    for (const [index, frame] of frames.entries()) {
      const received = deltasIn(frames.slice(0, index + 1))
      const resumed = await bodyOf({
        rows: rows.filter((row) => row.cursor > frame.id),
        after: frame.id,
      })
      for (const row of rows) {
        const delivered = firstFrameOf(row.cursor) <= index
        if (delivered)
          expect([row.cursor, deltasOf(resumed).includes(textOfRow(row))]).toEqual([
            row.cursor,
            false,
          ])
        else
          expect([row.cursor, received + deltasOf(resumed)]).toEqual([
            row.cursor,
            expect.stringContaining(textOfRow(row)),
          ])
      }
    }
  })

  test('a stream with no cursor reports no id', async () => {
    const body = await uiMessageStreamResponse(
      (async function* () {
        yield {
          type: 'chunk',
          key: { runId: 'r1', step: 0, attempt: 0 },
          chunk: { type: 'text-start', id: 'b1' },
        }
        yield {
          type: 'chunk',
          key: { runId: 'r1', step: 0, attempt: 0 },
          chunk: { type: 'text-delta', id: 'b1', text: 'plain' },
        }
      })(),
      { sseId: () => undefined },
    ).text()
    expect(body).toContain('plain')
    expect(body).not.toContain('id: ')
  })
})
