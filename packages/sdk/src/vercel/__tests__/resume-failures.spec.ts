import { expect, test } from 'bun:test'

import { eventPolicyEgressOf } from '../../event-policy'
import type { RemoteEvent, RemoteStoredEvent } from '../../remote/types'
import {
  assistant,
  call,
  chunk,
  expectRebuildAtEveryFrame,
  framesOf,
  messagesOf,
  result,
  storedRow,
  turnEnd,
  user,
} from './resume-fixture'

const markerOf = (message: {
  id: string
}): { type: 'data-user-message'; data: unknown; id: string } => ({
  type: 'data-user-message',
  data: message,
  id: message.id,
})

test('a failed turn with and without text rebuilds at every frame', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      assistant(1, 'partial'),
      storedRow(2, {
        type: 'run-failed',
        failure: { kind: 'provider', message: 'provider failed' },
      }),
      turnEnd(3, 'failed'),
      assistant(4, 'next', 'r2'),
      turnEnd(5, 'completed', 'r2'),
    ],
  })
  const silent: RemoteStoredEvent[] = [
    storedRow(1, { type: 'run-failed', failure: { kind: 'provider', message: 'provider failed' } }),
    turnEnd(2, 'failed'),
    assistant(3, 'next', 'r2'),
  ]
  await expectRebuildAtEveryFrame({ rows: silent })
})

test('a typed final_answer result rebuilds at every frame', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      call(1, 'final_answer', 'f1'),
      storedRow(2, {
        type: 'tool-result',
        name: 'final_answer',
        callId: 'f1',
        output: { ok: true },
      }),
      turnEnd(3),
      assistant(4, 'next', 'r2'),
    ],
  })
})

test('a redactor hold-back with an explicit text end and a durable row rebuilds', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      chunk(1, { type: 'text-start', id: 't1' }),
      chunk(2, { type: 'text-delta', id: 't1', text: 'hello ' }),
      chunk(3, { type: 'text-delta', id: 't1', text: 'trailing' }),
      chunk(4, { type: 'text-end', id: 't1' }),
      assistant(5, 'hello trailing'),
      turnEnd(6),
    ],
    options: { redact: (value) => value },
  })
})

test('a redactor hold-back at an abrupt source end rebuilds', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      chunk(1, { type: 'text-start', id: 't1' }),
      chunk(2, { type: 'text-delta', id: 't1', text: 'hello trailing' }),
    ],
    options: { redact: (value) => value },
  })
})

test('a durable tail that resends stored rows draws no duplicates and rebuilds', async () => {
  const rows = [assistant(1, 'a'), assistant(2, 'b')]
  const full = [...rows, assistant(3, 'c')]
  const live = async function* (): AsyncGenerator<RemoteStoredEvent | RemoteEvent> {
    yield rows[0] as RemoteStoredEvent
    yield rows[1] as RemoteStoredEvent
    yield assistant(3, 'c')
  }
  expect(await framesOf({ rows, live })).toEqual(await framesOf({ rows: full }))
  await expectRebuildAtEveryFrame({ rows: full })
})

test('a withheld tool output that emits no frame does not skip later text', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      call(1),
      storedRow(2, {
        type: 'tool-result',
        name: 'bash',
        callId: 'c1',
        policy: { result: 'withheld' },
      }),
      assistant(3, 'after'),
      turnEnd(4),
    ],
  })
})

test('a stream that ends mid-message rebuilds at every frame', async () => {
  await expectRebuildAtEveryFrame({ rows: [assistant(1, 'first'), assistant(2, 'second')] })
})

test('two tool-only turns and two empty turns rebuild without phantom messages', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      call(1),
      result(2),
      turnEnd(3),
      call(4, 'bash', 'c2', 'r2'),
      result(5, 'bash', 'c2', 'r2'),
      turnEnd(6, 'completed', 'r2'),
    ],
  })
  const empty = [turnEnd(1), turnEnd(2, 'completed', 'r2')]
  expect(await framesOf({ rows: empty })).toEqual([])
  await expectRebuildAtEveryFrame({ rows: empty })
})

test('D01 a queued marker survives an intervening row that draws no frame', async () => {
  const rows = [
    assistant(7, 'before'),
    user(8),
    storedRow(9, { type: 'turn-started', turnId: 'turn2', cause: 'input' }),
    assistant(10, 'after', 'r2'),
  ]
  const frames = await framesOf({ rows })
  const checkpoint = frames.find(
    (frame) => frame.chunk.type === 'start' && frame.chunk.messageId === 'r2',
  )
  if (checkpoint === undefined) throw new Error('no next-message start')
  const replay = await framesOf({ rows, resumeFrom: checkpoint.id })
  expect(
    replay.some((frame) => frame.chunk.type === 'data-user-message' && frame.chunk.id === 'e8'),
  ).toBe(true)
  await expectRebuildAtEveryFrame({ rows })
})

test('D01 a withheld user row cannot acknowledge the earlier queued marker', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      assistant(7, 'before'),
      user(8, 'keep'),
      user(9, 'withhold'),
      assistant(10, 'after', 'r2'),
    ],
    options: {
      includeUserMessages: (message) =>
        message.text === 'withhold' ? undefined : markerOf(message),
    },
  })
})

test('D03 a standalone trailing user marker rebuilds the message that received it', async () => {
  await expectRebuildAtEveryFrame({ rows: [assistant(7, 'before'), user(8)] })
})

test('live text, a tool call and durable text keep their order', async () => {
  const rows = [
    chunk(1, { type: 'text-start', id: 't1' }),
    chunk(2, { type: 'text-delta', id: 't1', text: 'before' }),
    chunk(3, { type: 'text-end', id: 't1' }),
    assistant(4, 'before'),
    call(5),
    result(6),
    chunk(7, { type: 'text-start', id: 't2' }),
    chunk(8, { type: 'text-delta', id: 't2', text: 'after' }),
    chunk(9, { type: 'text-end', id: 't2' }),
    assistant(10, 'after'),
  ]
  expect(await messagesOf(await framesOf({ rows }))).toMatchObject([
    {
      parts: [
        { type: 'text', text: 'before' },
        { type: 'dynamic-tool' },
        { type: 'text', text: 'after' },
      ],
    },
  ])
})

test('a policy that withholds reasoning and results rebuilds after every frame', async () => {
  const policy = eventPolicyEgressOf({
    includeToolInputs: true,
    includeToolResults: false,
    includeUserMessages: true,
    includeReasoning: false,
  })
  const rows = [call(1), result(2), assistant(3, 'after')].flatMap((item) =>
    policy(item.event).map((event) => ({ cursor: item.cursor, event })),
  )
  await expectRebuildAtEveryFrame({ rows })
})
