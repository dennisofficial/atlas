import { expect, test } from 'bun:test'

import { eventSource } from '../source'
import type { RemoteStoredEvent } from '../types'
import { resumePointOf } from '../../vercel/resume-stream'
import { parseResumeToken } from '../../vercel/resume-token'
import type { UiStreamOptions } from '../../vercel/ui-chunks'
import {
  assistant,
  call,
  chunk,
  framesOf,
  messagesOf,
  result,
  storedRow,
  turnEnd,
  user,
} from '../../vercel/__tests__/resume-fixture'
import { baselineOf, chatOf, frameEnds, serverBytes, storeServer } from './chat-fixture'

const chatRows: RemoteStoredEvent[] = [
  assistant(1, 'before'),
  call(2),
  user(3, 'steer now'),
  result(4),
  assistant(5, 'after steer'),
  turnEnd(6),
  call(7, 'write', 'c2', 'r2'),
  storedRow(8, { type: 'approval-requested', callId: 'c2', reason: 'approve?' }, 'r2'),
  turnEnd(9, 'paused', 'r2'),
  storedRow(10, { type: 'approval-answered', callId: 'c2', approved: true }, 'r2'),
  result(11, 'write', 'c2', 'r2'),
  assistant(12, 'after approval', 'r2'),
  turnEnd(13, 'completed', 'r2'),
  storedRow(17, { type: 'turn-started', turnId: 'turn3', cause: 'input' }),
  user(18, 'keep'),
  user(19, 'withhold'),
  assistant(20, 'next', 'r3'),
  turnEnd(21, 'completed', 'r3'),
  chunk(34, { type: 'text-start', id: 't1' }, 'r4'),
  chunk(35, { type: 'text-delta', id: 't1', text: 'held ' }, 'r4'),
  chunk(36, { type: 'text-delta', id: 't1', text: 'trailing' }, 'r4'),
  chunk(37, { type: 'text-end', id: 't1' }, 'r4'),
  assistant(38, 'held trailing', 'r4'),
  turnEnd(39, 'completed', 'r4'),
  assistant(40, 'unfinished', 'r5'),
]

const chatOptions = {
  includeReasoning: true,
  includeToolInputs: true,
  includeToolResults: true,
  includeUserMessages: (message: { id: string; text: string }) =>
    message.text === 'withhold'
      ? undefined
      : { type: 'data-user-message', data: message, id: message.id },
  redact: (value) => value,
} satisfies UiStreamOptions

const store = { rows: chatRows, options: chatOptions }

test('a resume reads every message the stream draws', async () => {
  const frames = await framesOf({ rows: chatRows, options: chatOptions })
  expect(await baselineOf(store)).toEqual(await messagesOf(frames))
  expect(parseResumeToken(frames.at(-1)?.id ?? '')?.position ?? 0).toBeGreaterThan(0)
})

test('a reconnect at every cut rebuilds the chat through a filtered Last-Event-ID replay', async () => {
  const bytes = await serverBytes(store)
  const expected = await baselineOf(store)
  const ends = frameEnds(bytes)
  const cuts = [...new Set([0, 1, 7, ...ends, ...ends.map((end) => Math.max(0, end - 1))])].filter(
    (cut) => cut < bytes.byteLength,
  )
  for (const cut of cuts) {
    const fake = storeServer({ rows: () => chatRows, options: chatOptions, cuts: [cut] })
    const { chat, transport } = chatOf({ fake })
    await chat.resumeStream()
    expect({ cut, status: chat.status }).toEqual({ cut, status: 'error' })
    const before = transport.resumeFrom
    await chat.resumeStream()
    expect(chat.status).toBe('ready')
    const last = fake.requests.at(-1)
    if (last === undefined) throw new Error('no reconnect request')
    expect({ cut, header: new Headers(last.headers).get('last-event-id') }).toEqual({
      cut,
      header: before === undefined ? null : String(before),
    })
    expect({ cut, messages: chat.messages }).toEqual({ cut, messages: expected })
  }
})

test('a reload seeds the server render and resumes from its last message', async () => {
  const expected = await baselineOf(store)
  const point = await resumePointOf(eventSource({ stored: chatRows }), chatOptions)
  const fake = storeServer({ rows: () => chatRows, options: chatOptions })
  const { chat } = chatOf({ fake, resumeFrom: point.resumeFrom, messages: point.messages })
  await chat.resumeStream()
  const request = fake.requests[0]
  if (request === undefined) throw new Error('no reconnect request')
  expect(new Headers(request.headers).get('last-event-id')).toBe(String(point.resumeFrom))
  expect(chat.messages).toEqual(expected)
})

test('a reload at every stored prefix catches up with the grown store', async () => {
  const expected = await baselineOf(store)
  for (const size of chatRows.keys()) {
    const prefix = chatRows.slice(0, size)
    const point = await resumePointOf(eventSource({ stored: prefix }), chatOptions)
    const fake = storeServer({ rows: () => chatRows, options: chatOptions })
    const { chat } = chatOf({ fake, resumeFrom: point.resumeFrom, messages: point.messages })
    await chat.resumeStream()
    expect({ size, messages: chat.messages }).toEqual({ size, messages: expected })
  }
})
