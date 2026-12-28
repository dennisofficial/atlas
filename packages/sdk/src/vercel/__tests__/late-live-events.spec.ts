import { describe, expect, test } from 'bun:test'

import type { RemoteStoredEvent } from '../../remote/types'
import { projectorOf } from '../projector'
import { assistant, call, result } from './resume-fixture'
import {
  OPTIONS,
  chunksOf,
  replayedMessages,
  stepChunk,
  stepMarker,
  storedMessages,
  tersely,
  textStream,
  turnEnded,
} from './step-fixture'

const liveCall = (args: { cursor: number; step: number; callId: string }): RemoteStoredEvent[] => [
  stepChunk({
    cursor: args.cursor,
    step: args.step,
    chunk: { type: 'tool-input-start', callId: args.callId, name: 'bash' },
  }),
  stepChunk({
    cursor: args.cursor + 1,
    step: args.step,
    chunk: { type: 'tool-input-delta', callId: args.callId, text: '{}' },
  }),
]

const liveStep = (args: { cursor: number; step: number; callId: string }): RemoteStoredEvent[] => [
  stepMarker({ cursor: args.cursor, kind: 'step-start', step: args.step }),
  ...textStream({ ...args, cursor: args.cursor + 1, id: 'live', text: `say ${args.step}` }),
  ...liveCall({ ...args, cursor: args.cursor + 4 }),
  stepMarker({ cursor: args.cursor + 6, kind: 'step-end', step: args.step }),
]

const storedStep = (args: { seq: number; step: number; callId: string }): RemoteStoredEvent[] => [
  assistant(args.seq, `say ${args.step}`, 'r1'),
  call(args.seq + 1, 'bash', args.callId, 'r1'),
  result(args.seq + 2, 'bash', args.callId, 'r1'),
]

const LATE: RemoteStoredEvent[] = [
  ...liveStep({ cursor: 100, step: 0, callId: 'c0' }),
  ...storedStep({ seq: 1, step: 0, callId: 'c0' }),
  ...storedStep({ seq: 4, step: 1, callId: 'c1' }),
  ...storedStep({ seq: 7, step: 2, callId: 'c2' }),
  ...liveStep({ cursor: 200, step: 1, callId: 'c1' }),
  ...liveStep({ cursor: 300, step: 2, callId: 'c2' }),
  ...liveStep({ cursor: 400, step: 3, callId: 'c3' }),
  ...storedStep({ seq: 10, step: 3, callId: 'c3' }),
  turnEnded(13, 'completed', 'r1'),
]

describe('live events that arrive after the rows of their own step', () => {
  test.each(['step', 'turn'] as const)('draw nothing twice, one message per %s', (messagePer) => {
    const options = { ...OPTIONS, messagePer }
    const settled = LATE.filter((row) => row.event.seq !== undefined || row.cursor < 200)
    const late = LATE.filter((row) => row.event.seq !== undefined || row.cursor < 400)
    expect(chunksOf({ rows: late, options })).toEqual(chunksOf({ rows: settled, options }))
  })

  test('leave the messages the rows alone draw', async () => {
    const stored = await storedMessages({ rows: LATE, options: OPTIONS })
    expect(tersely(await replayedMessages({ rows: LATE, options: OPTIONS }))).toEqual(
      tersely(stored),
    )
  })

  test('do not stop the next step from streaming', () => {
    const until = LATE.findIndex((row) => row.cursor === 406)
    const chunks = chunksOf({ rows: LATE.slice(0, until), options: OPTIONS })
    expect(chunks).toContainEqual({ type: 'start', messageId: 'r1#3' })
    expect(chunks).toContainEqual(expect.objectContaining({ type: 'text-delta', delta: 'say 3' }))
  })

  test('count from the step the live keys named when the model answered nothing', async () => {
    const rows = [
      ...storedStep({ seq: 1, step: 0, callId: 'c0' }),
      stepMarker({ cursor: 100, kind: 'step-start', step: 1 }),
      ...liveStep({ cursor: 200, step: 2, callId: 'c2' }),
      ...storedStep({ seq: 4, step: 2, callId: 'c2' }),
      ...liveStep({ cursor: 300, step: 2, callId: 'c2' }),
      turnEnded(7, 'completed', 'r1'),
    ]
    const stored = await storedMessages({ rows, options: OPTIONS })
    expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
    expect(tersely(await replayedMessages({ rows, options: OPTIONS }))).toEqual(tersely(stored))
  })
})

test('a call the model never finished is forgotten when the next step begins', () => {
  const projector = projectorOf({ options: OPTIONS })
  for (let step = 0; step < 5; step += 1) {
    projector.push(stepMarker({ cursor: 1, kind: 'step-start', step }).event)
    for (const row of liveCall({ cursor: 1, step, callId: `c${step}` })) projector.push(row.event)
    projector.push(assistant(step + 1, `say ${step}`, 'r1').event)
  }
  expect(projector.snapshot().state.known.map(([callId]) => callId)).toEqual(['c4'])
})

test('a result that lands after the next step began still carries the input of its call', () => {
  const chunks = chunksOf({
    rows: [
      assistant(1, 'first', 'r1'),
      call(2, 'bash', 'c1', 'r1'),
      stepMarker({ cursor: 100, kind: 'step-start', step: 1 }),
      ...textStream({ cursor: 101, step: 1, id: 'live', text: 'second' }),
      stepMarker({ cursor: 104, kind: 'step-start', step: 2 }),
      result(3, 'bash', 'c1', 'r1'),
    ],
    options: OPTIONS,
  })
  const opened = chunks.filter((chunk) => chunk.type === 'tool-input-available')
  expect(opened).toHaveLength(2)
  expect(opened[1]).toEqual(opened[0]!)
})
