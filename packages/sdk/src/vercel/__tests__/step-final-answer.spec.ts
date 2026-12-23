import { expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import type { RemoteStoredEvent } from '../../remote/types'
import { memoryEventStore } from '../../streams/memory'
import { assistant, call, result, storedRow } from './resume-fixture'
import {
  STEPPED,
  replayedMessages,
  stepMarker,
  storedMessages,
  tersely,
  turnEnded,
} from './step-fixture'
import { resumableRoute } from '../resume-route'
import { appendProjection, resumePointOfStore } from '../resume-store'
import { messagesOfChunks } from '../resume-stream'

const USAGE = { inputTokens: 900, outputTokens: 20 }

const cursors = (rows: readonly RemoteStoredEvent[]): RemoteStoredEvent[] =>
  rows.map((row, index) => ({ ...row, cursor: (index + 1) * 10 }))

/** The common Lotus ending: talk, run a tool, then answer in a step of its own. */
const rows: RemoteStoredEvent[] = cursors([
  assistant(1, 'let me look', 'r1'),
  call(2, 'bash', 'c1', 'r1'),
  result(3, 'bash', 'c1', 'r1'),
  stepMarker({ cursor: 0, kind: 'step-start', step: 1 }),
  storedRow(
    4,
    {
      type: 'tool-called',
      name: 'final_answer',
      callId: 'f1',
      input: { answer: 'done' },
      usage: USAGE,
    },
    'r1',
  ),
  storedRow(
    5,
    { type: 'tool-result', name: 'final_answer', callId: 'f1', output: { answer: 'done' } },
    'r1',
  ),
  turnEnded(6, 'completed', 'r1'),
])

const storeRows = rows.map((row) => ({ id: `e${String(row.cursor)}`, event: row.event }))

const framesOf = async (body: string): Promise<UIMessageChunk[]> =>
  body.split('\n\n').flatMap((frame) => {
    const data = /^data: (.*)$/m.exec(frame)?.[1]
    return data === undefined || data === '[DONE]' ? [] : [JSON.parse(data) as UIMessageChunk]
  })

const storeOf = async () => {
  const store = memoryEventStore()
  await appendProjection({ store, streamId: 's', rows: storeRows, options: STEPPED })
  return store
}

test('a step that only called final_answer is a step of its own', async () => {
  const stored = await storedMessages({ rows, options: STEPPED })
  expect(stored.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
  expect(stored[1]?.parts).toEqual([])
  expect(stored[1]?.metadata).toMatchObject({ output: { answer: 'done' }, usage: USAGE })
  expect(stored[0]?.metadata).toBeUndefined()
})

test('a live stream and a stored replay agree on the final-answer step', async () => {
  const stored = await storedMessages({ rows, options: STEPPED })
  expect(tersely(await replayedMessages({ rows, options: STEPPED }))).toEqual(tersely(stored))
})

test('a reload of the final-answer step draws it from its own message entry', async () => {
  const store = await storeOf()
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: STEPPED })
  const stored = await storedMessages({ rows, options: STEPPED })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#1'])
  expect(tersely(point.messages)).toEqual(tersely(stored.slice(-1)))
})

test('a reconnect on the final-answer step replays that step and nothing before it', async () => {
  const store = await storeOf()
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: STEPPED })
  const stored = await storedMessages({ rows, options: STEPPED })
  const route = resumableRoute({ store, streamId: 's', options: STEPPED, follow: false })
  const resumed = await framesOf(
    await (
      await route(new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }))
    ).text(),
  )
  const messages = await messagesOfChunks(resumed)
  expect(messages.map((message) => message.id)).toEqual(['r1#1'])
  expect(tersely(messages)).toEqual(tersely(stored.slice(-1)))
  const whole = await framesOf(await (await route(new Request('https://x.test'))).text())
  expect(tersely(await messagesOfChunks(whole))).toEqual(tersely(stored))
})

test('the final-answer step draws the same message with or without its marker', async () => {
  const stored = await storedMessages({ rows, options: STEPPED })
  const withoutMarkers = rows.filter((row) => row.event.type !== 'step-start')
  expect(tersely(await replayedMessages({ rows: withoutMarkers, options: STEPPED }))).toEqual(
    tersely(stored),
  )
})
