import { expect, test } from 'bun:test'

import { memoryEventStore } from '../../streams/memory'
import { resumableRoute } from '../../vercel/resume-route'
import { appendProjection } from '../../vercel/resume-store'
import { parseResumeToken } from '../../vercel/resume-token'
import { assistant, call, result } from '../../vercel/__tests__/resume-fixture'
import { STEPPED, turnEnded } from '../../vercel/__tests__/step-fixture'
import { chatOf, fakeFetch } from './chat-fixture'

const rows = [
  assistant(1, 'first', 'r1'),
  call(2, 'bash', 'c1', 'r1'),
  result(3, 'bash', 'c1', 'r1'),
]

const serverOf = async () => {
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rows.map((row) => ({ id: `e${String(row.cursor)}`, event: row.event })),
    options: STEPPED,
  })
  return resumableRoute({ store, streamId: 's', options: STEPPED, follow: false })
}

test('a real resumable route advances the transport to the last frame token', async () => {
  const route = await serverOf()
  const fake = fakeFetch(
    async (request) => (await route(request)).body as ReadableStream<Uint8Array>,
  )
  const { chat, transport } = chatOf({ fake })
  expect(transport.resumeFrom).toBeUndefined()
  await chat.resumeStream()
  const token = transport.resumeFrom
  expect(parseResumeToken(token)).toBeDefined()
  expect(chat.messages.map((message) => message.id)).toEqual(['r1#0'])
})

test('a reconnect sends the token the last frame carried', async () => {
  const route = await serverOf()
  const fake = fakeFetch(
    async (request) => (await route(request)).body as ReadableStream<Uint8Array>,
  )
  const { chat, transport } = chatOf({ fake })
  await chat.resumeStream()
  const token = transport.resumeFrom
  await chat.resumeStream()
  expect(fake.requests[0]?.headers.get('last-event-id')).toBeNull()
  expect(fake.requests[1]?.headers.get('last-event-id')).toBe(token ?? '')
  expect(chat.messages.map((message) => message.id)).toEqual(['r1#0'])
})

test('a turn row after the open message keeps the token on the open message', async () => {
  const store = memoryEventStore()
  const all = [...rows, turnEnded(4, 'completed', 'r1')]
  await appendProjection({
    store,
    streamId: 's',
    rows: all.map((row) => ({ id: `e${String(row.cursor)}`, event: row.event })),
    options: STEPPED,
  })
  const route = resumableRoute({ store, streamId: 's', options: STEPPED, follow: false })
  const fake = fakeFetch(
    async (request) => (await route(request)).body as ReadableStream<Uint8Array>,
  )
  const { chat, transport } = chatOf({ fake })
  await chat.resumeStream()
  expect(transport.resumeFrom).toBeDefined()
  expect(chat.messages.map((message) => message.id)).toEqual(['r1#0'])
})
