import { expect, test } from 'bun:test'

import {
  assistant,
  call,
  expectRebuildAtEveryFrame,
  framesOf,
  messagesOf,
  result,
  startPositionsOf,
  storedRow,
  turnEnd,
  user,
} from './resume-fixture'

test('replacement B: each delta carries the position of its own message start', async () => {
  const frames = await framesOf({
    rows: [assistant(7, 'first', 'r7'), assistant(8, 'second', 'r8'), assistant(9, 'third', 'r9')],
  })
  const deltas = frames.filter((frame) => frame.chunk.type === 'text-delta')
  const starts = startPositionsOf(frames)
  const second = starts.get('r8')
  const third = starts.get('r9')
  if (second === undefined || third === undefined) throw new Error('missing message start')
  const secondId = frames[second]?.id ?? ''
  const thirdId = frames[third]?.id ?? ''
  expect(deltas.map((frame) => frame.id)).toEqual([frames[0]?.id ?? '', secondId, thirdId])
  for (const delta of deltas)
    expect(frames.find((frame) => frame.id === delta.id)?.chunk.type).toBe('start')
  await expectRebuildAtEveryFrame({
    rows: [assistant(7, 'first', 'r7'), assistant(8, 'second', 'r8'), assistant(9, 'third', 'r9')],
  })
})

test('replacement C02: reconnect at every frame preserves the queued user marker', async () => {
  const rows = [assistant(7, 'before'), user(8), assistant(9, 'after')]
  const frames = await framesOf({ rows })
  for (const [index, frame] of frames.entries()) {
    const prefix = await messagesOf(frames.slice(0, index + 1))
    prefix.pop()
    const rebuilt = [
      ...prefix,
      ...(await messagesOf(await framesOf({ rows, resumeFrom: frame.id }))),
    ]
    expect({
      index,
      marked: rebuilt.some((message) =>
        message.parts.some((part) => part.type === 'data-user-message' && part.id === 'e8'),
      ),
    }).toEqual({ index, marked: true })
  }
})

test('replacement C05: dropping a multi-row message replays all its completed and partial rows', async () => {
  const rows = [
    assistant(7, 'before'),
    storedRow(8, {
      type: 'assistant-said',
      parts: [
        { type: 'text', text: 'one' },
        { type: 'text', text: 'two' },
      ],
    }),
  ]
  const all = await framesOf({ rows })
  const checkpoint = all.find(
    (frame) => frame.chunk.type === 'text-delta' && frame.chunk.delta === 'one',
  )
  expect(checkpoint?.id).toBe(all[0]?.id)
  const replay = await framesOf({ rows, resumeFrom: checkpoint?.id })
  const deltas = replay.filter((frame) => frame.chunk.type === 'text-delta')
  expect(deltas.map((frame) => (frame.chunk as { delta: string }).delta).join('')).toBe(
    'beforeonetwo',
  )
  await expectRebuildAtEveryFrame({ rows })
})

test('D02 interleaved user markers in the middle of one message rebuild at every frame', async () => {
  await expectRebuildAtEveryFrame({
    rows: [assistant(1, 'a'), user(2), assistant(3, 'b'), user(4), assistant(5, 'c')],
  })
})

test('D02 a steer with a tool call rebuilds at every frame', async () => {
  await expectRebuildAtEveryFrame({
    rows: [assistant(1, 'before'), call(2), user(3), result(4), assistant(5, 'after')],
  })
})

test('D02 dropping the in-flight message after a steer replays its pre-steer text', async () => {
  const rows = [assistant(1, 'before'), user(2), assistant(3, 'after')]
  const frames = await framesOf({ rows })
  const expected = await messagesOf(frames)
  expect(expected).toHaveLength(1)
  const index = frames.findIndex(
    (frame) => frame.chunk.type === 'text-delta' && frame.chunk.delta === 'after',
  )
  const checkpoint = frames[index]
  if (checkpoint === undefined) throw new Error('no checkpoint')
  const prefix = await messagesOf(frames.slice(0, index + 1))
  prefix.pop()
  const replay = await messagesOf(await framesOf({ rows, resumeFrom: checkpoint.id }))
  expect([...prefix, ...replay]).toEqual(expected)
})

test('D02 dropping the in-flight message after an approval pause keeps its input', async () => {
  const rows = [
    call(1),
    storedRow(2, { type: 'approval-requested', callId: 'c1', reason: 'approve?' }),
    turnEnd(3, 'paused'),
    storedRow(4, { type: 'approval-answered', callId: 'c1', approved: true }),
    result(5),
    assistant(6, 'after approval'),
    turnEnd(7),
  ]
  const frames = await framesOf({ rows })
  const expected = await messagesOf(frames)
  expect(expected).toHaveLength(1)
  const checkpoint = frames.find((frame) => frame.chunk.type === 'tool-output-available')
  if (checkpoint === undefined) throw new Error('no checkpoint')
  expect(await messagesOf(await framesOf({ rows, resumeFrom: checkpoint.id }))).toEqual(expected)
  await expectRebuildAtEveryFrame({ rows })
})

test('an approval pause before a later independent turn rebuilds at every frame', async () => {
  await expectRebuildAtEveryFrame({
    rows: [
      call(1),
      storedRow(2, { type: 'approval-requested', callId: 'c1', reason: 'approve?' }),
      turnEnd(3, 'paused'),
      user(4),
      assistant(5, 'next', 'r2'),
      turnEnd(6, 'completed', 'r2'),
    ],
  })
})
