import { describe, expect, test } from 'bun:test'

import type { RemoteStoredEvent } from '../../remote/types'
import { assistant, call, result } from './resume-fixture'
import {
  STEPPED,
  droppableOf,
  replayedMessages,
  stepChunk,
  stepMarker,
  storedMessages,
  tersely,
  textOf,
  textStream,
  turnEnded,
} from './step-fixture'

describe('a chunk names the step it belongs to', () => {
  test('a step whose marker was dropped does not duplicate its text', async () => {
    const rows: RemoteStoredEvent[] = [
      assistant(1, 'first', 'r1'),
      call(2, 'bash', 'c1', 'r1'),
      result(3, 'bash', 'c1', 'r1'),
      ...textStream({ cursor: 100, step: 1, id: 'live-1', text: 'second' }),
      assistant(7, 'second', 'r1'),
      turnEnded(8, 'completed', 'r1'),
    ]
    const stored = await storedMessages({ rows, options: STEPPED })
    const replayed = await replayedMessages({ rows, options: STEPPED })
    expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
    expect(textOf(stored)).toEqual([['first'], ['second']])
    expect(tersely(replayed)).toEqual(tersely(stored))
  })

  test('a tool input streamed before its call lands in the step that made it', async () => {
    const rows: RemoteStoredEvent[] = [
      assistant(1, 'first', 'r1'),
      call(2, 'bash', 'c1', 'r1'),
      result(3, 'bash', 'c1', 'r1'),
      stepChunk({
        cursor: 100,
        step: 1,
        chunk: { type: 'tool-input-start', callId: 'c2', name: 'bash' },
      }),
      stepChunk({
        cursor: 101,
        step: 1,
        chunk: { type: 'tool-input-delta', callId: 'c2', text: '{"a":' },
      }),
      call(4, 'bash', 'c2', 'r1'),
      result(5, 'bash', 'c2', 'r1'),
      turnEnded(6, 'completed', 'r1'),
    ]
    const options = { ...STEPPED, includeToolInputs: true, includeToolResults: true }
    const stored = await storedMessages({ rows, options })
    expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
    expect(tersely(await replayedMessages({ rows, options }))).toEqual(tersely(stored))
  })

  test('a retried step keeps one message', async () => {
    const rows: RemoteStoredEvent[] = [
      stepMarker({ cursor: 100, kind: 'step-start', step: 0, attempt: 0 }),
      stepMarker({ cursor: 101, kind: 'step-end', step: 0, attempt: 0 }),
      stepMarker({ cursor: 102, kind: 'step-start', step: 0, attempt: 1 }),
      ...textStream({ cursor: 103, step: 0, id: 'a1', text: 'answer', attempt: 1 }),
      assistant(1, 'answer', 'r1'),
      turnEnded(2, 'completed', 'r1'),
    ]
    const replayed = await replayedMessages({ rows, options: STEPPED })
    expect(replayed.map((message) => message.id)).toEqual(['r1#0'])
  })

  test('a step the model answered nothing does not take a number of its own', async () => {
    const rows: RemoteStoredEvent[] = [
      stepMarker({ cursor: 100, kind: 'step-start', step: 0 }),
      ...textStream({ cursor: 101, step: 0, id: 'a', text: 'first' }),
      stepMarker({ cursor: 104, kind: 'step-end', step: 0 }),
      assistant(1, 'first', 'r1'),
      stepMarker({ cursor: 105, kind: 'step-start', step: 1 }),
      stepMarker({ cursor: 106, kind: 'step-end', step: 1 }),
      stepMarker({ cursor: 107, kind: 'step-start', step: 2 }),
      ...textStream({ cursor: 108, step: 2, id: 'b', text: 'second' }),
      stepMarker({ cursor: 111, kind: 'step-end', step: 2 }),
      assistant(2, 'second', 'r1'),
      turnEnded(3, 'completed', 'r1'),
    ]
    const stored = await storedMessages({ rows, options: STEPPED })
    const replayed = await replayedMessages({ rows, options: STEPPED })
    expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
    expect(textOf(replayed)).toEqual([['first'], ['second']])
    expect(tersely(replayed)).toEqual(tersely(stored))
  })

  test('a run that starts on a result keeps the step of its first reply', async () => {
    const rows: RemoteStoredEvent[] = [
      result(1, 'bash', 'c1', 'r1'),
      ...textStream({ cursor: 100, step: 0, id: 'a', text: 'done' }),
      assistant(2, 'done', 'r1'),
      turnEnded(3, 'completed', 'r1'),
    ]
    const stored = await storedMessages({ rows, options: STEPPED })
    expect(stored.map((message) => message.id)).toEqual(['r1#0'])
    expect(tersely(await replayedMessages({ rows, options: STEPPED }))).toEqual(tersely(stored))
  })
})

describe('any tail of best-effort rows leaves the durable projection alone', () => {
  const rows: RemoteStoredEvent[] = [
    stepMarker({ cursor: 100, kind: 'step-start', step: 0 }),
    ...textStream({ cursor: 101, step: 0, id: 'a', text: 'first' }),
    stepMarker({ cursor: 104, kind: 'step-end', step: 0 }),
    assistant(1, 'first', 'r1'),
    call(2, 'bash', 'c1', 'r1'),
    result(3, 'bash', 'c1', 'r1'),
    stepMarker({ cursor: 105, kind: 'step-start', step: 1 }),
    ...textStream({ cursor: 106, step: 1, id: 'b', text: 'second' }),
    assistant(4, 'second', 'r1'),
    stepMarker({ cursor: 109, kind: 'step-start', step: 2 }),
    ...textStream({ cursor: 110, step: 2, id: 'c', text: 'third' }),
    stepMarker({ cursor: 113, kind: 'step-end', step: 2 }),
    assistant(5, 'third', 'r1'),
    turnEnded(6, 'completed', 'r1'),
  ]

  test('every subset of chunks and markers draws the messages the rows alone draw', async () => {
    const droppable = droppableOf(rows)
    const stored = await storedMessages({ rows, options: STEPPED })
    const expected = JSON.stringify(tersely(stored))
    expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1', 'r1#2'])
    const drawn: string[] = []
    for (let mask = 0; mask < 2 ** droppable.length; mask += 1) {
      const kept = rows.filter(
        (row) => !droppable.includes(row) || ((mask >> droppable.indexOf(row)) & 1) === 1,
      )
      const replayed = tersely(await replayedMessages({ rows: kept, options: STEPPED }))
      drawn.push(JSON.stringify(replayed))
    }
    expect(drawn.filter((value) => value !== expected)).toEqual([])
  }, 30_000)
})
