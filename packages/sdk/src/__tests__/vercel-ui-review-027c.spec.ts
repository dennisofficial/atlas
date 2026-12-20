import { expect, test } from 'bun:test'

import type { RemoteEvent } from '../remote/types'
import { rowOf, type UiEvent } from '../vercel/ui-chunks'
import { uiMessagesOf } from '../vercel/messages'
import { delta, drawnOf, ended, row, source } from './remote-027b-fixture'

test('reconciling a missing suffix must not consume the next durable text block', async () => {
  const events: RemoteEvent[] = [delta('Hello '), row(1, 'Hello world'), row(2, 'world'), ended]
  expect(await drawnOf(events)).toBe('Hello worldworld')
})

test('a drawn suffix must not become live evidence for the next row', async () => {
  const events: RemoteEvent[] = [delta('A'), row(1, 'AB'), row(2, 'BC'), ended]
  expect(await drawnOf(events)).toBe('ABBC')
})

test('a marker with a row sequence is still a notice, not a stored row', async () => {
  const marker: RemoteEvent = {
    type: 'stream-error',
    id: 'oversized:row-1',
    seq: 1,
    message: 'A stored event was too large to send.',
    dropped: 1,
  }
  expect(rowOf(marker as unknown as UiEvent)).toBeUndefined()
  const messages = await uiMessagesOf(source([marker]))
  expect(messages).toHaveLength(1)
  expect(messages[0]?.parts[0]).toMatchObject({
    type: 'text',
    text: 'A stored event was too large to send. (1 event(s) dropped)',
  })
})
