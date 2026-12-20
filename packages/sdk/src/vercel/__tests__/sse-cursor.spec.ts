import { describe, expect, test } from 'bun:test'

import { eventSource } from '../../remote/source'
import type { RemoteEvent, RemoteStoredEvent } from '../../remote/types'
import { uiMessageStreamResponse } from '../ui-stream'

type Frame = { id: number; data: Record<string, unknown> }

const rowOf = (seq: number, runId: string, parts: { type: 'text'; text: string }[]): RemoteEvent =>
  ({
    type: 'assistant-said',
    id: `e${seq}`,
    seq,
    threadId: 't1',
    runId,
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    parts,
  }) as RemoteEvent

const stored = (
  cursor: number,
  runId: string,
  parts: { type: 'text'; text: string }[],
): RemoteStoredEvent => ({ cursor, event: rowOf(cursor, runId, parts) })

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

describe('an SSE frame carries the cursor to resume from, at a message boundary', () => {
  test('each message tag is the cursor of the row before it', async () => {
    const rows = [
      stored(7, 'r7', [{ type: 'text', text: 'first' }]),
      stored(8, 'r8', [{ type: 'text', text: 'second' }]),
      stored(9, 'r9', [{ type: 'text', text: 'third' }]),
    ]
    const frames = framesOf(await bodyOf({ rows }))
    const deltas = frames
      .filter((frame) => frame.data['type'] === 'text-delta')
      .map((frame) => [frame.data['delta'], frame.id])
    expect(deltas).toEqual([
      ['first', 0],
      ['second', 7],
      ['third', 8],
    ])
  })

  test('a row opening frame does not acknowledge that row', async () => {
    const rows = [stored(7, 'r7', [{ type: 'text', text: 'not delivered yet' }])]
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

  test('a reconnect after every frame replays the message in flight and no earlier row', async () => {
    const rows = [
      stored(7, 'r7', [{ type: 'text', text: 'first' }]),
      stored(8, 'r8', [{ type: 'text', text: 'second' }]),
      stored(9, 'r9', [{ type: 'text', text: 'third' }]),
    ]
    const frames = framesOf(await bodyOf({ rows }))
    for (const [index, frame] of frames.entries()) {
      const resumed = await bodyOf({
        rows: rows.filter((row) => row.cursor > frame.id),
        after: frame.id,
      })
      const prefix = deltasIn(frames.filter((item) => item.id < frame.id))
      expect([index, prefix + deltasOf(resumed)]).toEqual([index, 'firstsecondthird'])
    }
  })

  test('a completed row of a multi-row message is replayed from the message start', async () => {
    const rows = [
      stored(7, 'r7', [
        { type: 'text', text: 'one' },
        { type: 'text', text: 'two' },
      ]),
      stored(8, 'r8', [{ type: 'text', text: 'three' }]),
    ]
    const frames = framesOf(await bodyOf({ rows }))
    const first = frames.find((frame) => frame.data['delta'] === 'one')
    if (first === undefined) throw new Error('no frame for the first part')
    expect(first.id).toBe(0)
    const resumed = await bodyOf({ rows, after: first.id })
    expect(deltasOf(resumed)).toBe('onetwothree')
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
