import { expect, test } from 'bun:test'

import { eventSource } from '../source'
import type { RemoteStoredEvent } from '../types'
import { resumePointOf } from '../../vercel/resume-stream'
import { assistant, turnEnd, user } from '../../vercel/__tests__/resume-fixture'
import { baselineOf, chatOf, frameEnds, serverBytes, storeServer } from './chat-fixture'

const markers = { includeUserMessages: true }

test('a reload before the first reply seeds nothing the replay cannot replace', async () => {
  const stored = [user(1, 'hello')]
  const point = await resumePointOf(eventSource({ stored }), markers)
  const { chat } = chatOf({
    fake: storeServer({ rows: () => stored, options: markers }),
    resumeFrom: point.resumeFrom,
    messages: point.messages,
  })
  await chat.resumeStream()
  expect(chat.messages).toEqual(await baselineOf({ rows: stored, options: markers }))
})

test('a reload before the first reply leaves no orphan once the store grows', async () => {
  const stored = [user(1, 'hello')]
  const grown = [...stored, assistant(2, 'hello back')]
  const point = await resumePointOf(eventSource({ stored }), markers)
  const { chat } = chatOf({
    fake: storeServer({ rows: () => grown, options: markers }),
    resumeFrom: point.resumeFrom,
    messages: point.messages,
  })
  await chat.resumeStream()
  expect(chat.messages).toEqual(await baselineOf({ rows: grown, options: markers }))
})

test('a user message that opens the log before an empty turn is replaced by id', async () => {
  const rows = [user(1, 'hello'), turnEnd(2, 'stopped'), assistant(3, 'later', 'r2')]
  const expected = await baselineOf({ rows, options: markers })
  for (const size of [2, 3]) {
    const prefix = rows.slice(0, size)
    const point = await resumePointOf(eventSource({ stored: prefix }), markers)
    const { chat } = chatOf({
      fake: storeServer({ rows: () => rows, options: markers }),
      resumeFrom: point.resumeFrom,
      messages: point.messages,
    })
    await chat.resumeStream()
    expect({ size, messages: chat.messages }).toEqual({ size, messages: expected })
  }
})

const turns: RemoteStoredEvent[] = [
  assistant(1, 'first', 'a'),
  turnEnd(2, 'completed', 'a'),
  user(3, 'more'),
  assistant(4, 'second', 'b'),
  turnEnd(5, 'completed', 'b'),
  assistant(6, 'third', 'c'),
]

test('a second disconnect during the replay still rebuilds the chat', async () => {
  const store = { rows: turns, options: markers }
  const expected = await baselineOf(store)
  const ends = frameEnds(await serverBytes(store))
  for (const first of ends) {
    for (const second of ends) {
      const fake = storeServer({ rows: () => turns, options: markers, cuts: [first, second] })
      const { chat } = chatOf({ fake })
      await chat.resumeStream()
      await chat.resumeStream()
      await chat.resumeStream()
      expect({ first, second, messages: chat.messages }).toEqual({
        first,
        second,
        messages: expected,
      })
    }
  }
})
