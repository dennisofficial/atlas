import { expect, test } from 'bun:test'

import { appendProjection, messagesBefore, resumePointOfStore } from '../../vercel/resume-store'
import { assistant, user } from '../../vercel/__tests__/resume-fixture'
import { storeFingerprintOf } from '../../vercel/resume-projection'
import { kvEventStore } from '../kv'

const storeOf = () => {
  const values = new Map<string, string>()
  return kvEventStore({
    client: {
      get: async (key) => values.get(key),
      set: async (key, value) => {
        values.set(key, value)
      },
      list: async ({ prefix, startAfter, limit = 1000 }) =>
        [...values.keys()]
          .filter((key) => key.startsWith(prefix) && (startAfter === undefined || key > startAfter))
          .sort()
          .slice(0, limit),
    },
  })
}

test('KV latestSnapshot never reads a head after the upper cursor with position zero', async () => {
  const store = storeOf()
  const row = assistant(1, 'first', 'r1')
  await appendProjection({
    store,
    streamId: 's',
    rows: [{ id: 'e1', event: row.event }],
    options: {},
  })
  const snapshot = await store.latestSnapshot?.({
    streamId: 's',
    fingerprint: storeFingerprintOf({}),
    atOrBeforeRow: 0,
  })
  expect(snapshot?.rowCursor).toBe(0)
})

test('KV reload of a single stored message returns it', async () => {
  const store = storeOf()
  const row = assistant(1, 'first', 'r1')
  await appendProjection({
    store,
    streamId: 's',
    rows: [{ id: 'e1', event: row.event }],
    options: {},
  })
  const point = await resumePointOfStore({ store, streamId: 's', last: 1 })
  expect(point.messages.map((message) => message.id)).toEqual(['r1'])
})

test('KV kind keys keep the start after a withheld prefix and messageAt finds every message', async () => {
  const store = storeOf()
  const hidden = user(1)
  await appendProjection({
    store,
    streamId: 's',
    rows: [{ id: 'e1', event: hidden.event }],
    options: {},
  })
  const rows = [assistant(2, 'first', 'r1'), assistant(3, 'second', 'r2')].map((row) => ({
    id: row.event.id as string,
    event: row.event,
  }))
  await appendProjection({ store, streamId: 's', rows, options: {} })
  const fingerprint = storeFingerprintOf({})
  expect(await store.messageAt?.({ streamId: 's', fingerprint, messageId: 'r1' })).toMatchObject({
    messageId: 'r1',
    rowCursor: 1,
    position: 0,
  })
  const anchor = await store.messageAt?.({ streamId: 's', fingerprint, messageId: 'r1' })
  expect(
    (
      await store.snapshotAt?.({
        streamId: 's',
        fingerprint,
        rowCursor: anchor?.rowCursor ?? 0,
        position: anchor?.position ?? 0,
      })
    )?.kind,
  ).toBe('start')
  expect(
    (await messagesBefore({ store, streamId: 's', before: 'r2', limit: 1 })).map((m) => m.id),
  ).toEqual(['r1'])
})
