import { expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import type { RemoteStoredEvent } from '../../remote/types'
import { memoryEventStore } from '../../streams/memory'
import type { StoreRow } from '../../streams/port'
import { resumableRoute } from '../resume-route'
import { appendProjection, messagesBefore, resumePointOfStore } from '../resume-store'
import { assistant, call, messagesOf, result } from './resume-fixture'
import { STEPPED, tersely, turnEnded } from './step-fixture'

const twoSteps: RemoteStoredEvent[] = [
  assistant(1, 'let me look', 'r1'),
  call(2, 'read_file', 'c1', 'r1'),
  result(3, 'read_file', 'c1', 'r1'),
  assistant(4, 'found it', 'r1'),
  turnEnded(5, 'completed', 'r1'),
]

const rowsOf = (rows: readonly RemoteStoredEvent[]): StoreRow[] =>
  rows.map((row) => ({ id: `e${String(row.cursor)}`, event: row.event }))

const storeOf = async (rows: readonly RemoteStoredEvent[]) => {
  const store = memoryEventStore()
  await appendProjection({ store, streamId: 's', rows: rowsOf(rows), options: STEPPED })
  return store
}

const framesOf = async (body: string): Promise<UIMessageChunk[]> =>
  body.split('\n\n').flatMap((frame) => {
    const data = /^data: (.*)$/m.exec(frame)?.[1]
    return data === undefined || data === '[DONE]' ? [] : [JSON.parse(data) as UIMessageChunk]
  })

test('a reconnect inside a step replays only that step', async () => {
  const store = await storeOf(twoSteps)
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: STEPPED })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#1'])
  const route = resumableRoute({ store, streamId: 's', options: STEPPED, follow: false })
  const response = await route(
    new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }),
  )
  const replayed = await messagesOf(
    (await framesOf(await response.text())).map((chunk) => ({ id: 't', chunk })),
  )
  expect(tersely(replayed)).toEqual(tersely(point.messages))
})

test('a reload of a stepped stream pages by step', async () => {
  const store = await storeOf([
    ...twoSteps,
    assistant(6, 'third', 'r2'),
    turnEnded(7, 'completed', 'r2'),
  ])
  const point = await resumePointOfStore({ store, streamId: 's', last: 2, options: STEPPED })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#1', 'r2#0'])
  const before = await messagesBefore({
    store,
    streamId: 's',
    before: 'r1#1',
    limit: 5,
    options: STEPPED,
  })
  expect(before.map((message) => message.id)).toEqual(['r1#0'])
  expect(await messagesBefore({ store, streamId: 's', before: 'r1#1', limit: 5 })).toEqual([])
})

test('a projection appended batch by batch draws the whole stepped thread', async () => {
  const store = memoryEventStore()
  for (const row of rowsOf(twoSteps))
    await appendProjection({ store, streamId: 's', rows: [row], options: STEPPED })
  const point = await resumePointOfStore({ store, streamId: 's', last: 5, options: STEPPED })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#0', 'r1#1'])
  const route = resumableRoute({ store, streamId: 's', options: STEPPED, follow: false })
  const whole = await messagesOf(
    (await framesOf(await (await route(new Request('https://x.test'))).text())).map((chunk) => ({
      id: 't',
      chunk,
    })),
  )
  expect(tersely(whole)).toEqual(tersely(point.messages))
})
