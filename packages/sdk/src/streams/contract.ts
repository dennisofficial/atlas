import type { RemoteEvent, RemoteStoredEvent } from '../remote/types'
import type { RemoteEventStore, StoreMessageEntry, StoreRow } from './port'

export type EventStoreCase = { name: string; run(): Promise<void> }

const fail = (message: string): never => {
  throw new Error(message)
}

const equal = (actual: unknown, expected: unknown, what: string): void => {
  const left = JSON.stringify(actual)
  const right = JSON.stringify(expected)
  if (left !== right) fail(`${what}: expected ${right}, got ${left}`)
}

const row = (id: string, text: string): StoreRow => ({
  id,
  event: { type: 'assistant-said', id, parts: [{ type: 'text', text }] } as unknown as RemoteEvent,
})

const cursorsOf = (rows: readonly RemoteStoredEvent[]): number[] =>
  rows.map((entry) => entry.cursor)

const entryOf = (args: {
  messageId: string
  rowCursor: number
  position: number
}): StoreMessageEntry => ({
  streamId: 's1',
  fingerprint: 'f1',
  messageId: args.messageId,
  rowCursor: args.rowCursor,
  position: args.position,
  chunkCount: args.position,
})

/**
 * The conformance cases every `RemoteEventStore` must pass. Register them with your test runner:
 * `for (const test of eventStoreContract(makeStore)) it(test.name, test.run)`.
 */
export const eventStoreContract = (
  makeStore: () => RemoteEventStore,
): readonly EventStoreCase[] => [
  {
    name: 'append assigns increasing cursors and read returns them in order',
    async run() {
      const store = makeStore()
      const appended = await store.append({
        streamId: 's1',
        rows: [row('a', 'one'), row('b', 'two')],
      })
      equal(appended.stored, true, 'stored')
      equal(appended.duplicate, false, 'duplicate')
      equal(appended.cursor, 2, 'append cursor')
      equal(cursorsOf(appended.rows), [1, 2], 'appended cursors')
      const page = await store.read({ streamId: 's1', after: 0 })
      equal(cursorsOf(page.rows), [1, 2], 'read cursors')
      equal(page.head, 2, 'head')
    },
  },
  {
    name: 'a resend dedups on the row id and stores nothing again',
    async run() {
      const store = makeStore()
      await store.append({ streamId: 's1', rows: [row('a', 'one')] })
      const again = await store.append({ streamId: 's1', rows: [row('a', 'one'), row('b', 'two')] })
      equal(again.stored, true, 'one new row')
      equal(cursorsOf(again.rows), [1, 2], 'resend keeps the first cursor')
      const only = await store.append({ streamId: 's1', rows: [row('a', 'one')] })
      equal(only.stored, false, 'nothing new')
      equal(only.duplicate, true, 'duplicate')
      equal((await store.read({ streamId: 's1', after: 0 })).rows.length, 2, 'row count')
    },
  },
  {
    name: 'read after a cursor pages without repeating and reports the head',
    async run() {
      const store = makeStore()
      await store.append({ streamId: 's1', rows: [row('a', '1'), row('b', '2'), row('c', '3')] })
      const first = await store.read({ streamId: 's1', after: 0, limit: 2 })
      equal(cursorsOf(first.rows), [1, 2], 'first page')
      equal(first.head, 3, 'head past the page')
      const second = await store.read({ streamId: 's1', after: 2, limit: 2 })
      equal(cursorsOf(second.rows), [3], 'second page')
    },
  },
  {
    name: 'streams keep their own rows and head',
    async run() {
      const store = makeStore()
      await store.append({ streamId: 's1', rows: [row('a', '1')] })
      await store.append({ streamId: 's2', rows: [row('b', '2')] })
      const s1 = await store.read({ streamId: 's1', after: 0 })
      const s2 = await store.read({ streamId: 's2', after: 0 })
      equal(s1.rows.length, 1, 's1 rows')
      equal(s2.rows.length, 1, 's2 rows')
      equal(s1.head, 1, 's1 head')
      if (store.head !== undefined) equal(await store.head({ streamId: 's1' }), 1, 's1 head call')
    },
  },
  {
    name: 'a row id repeated in one batch stores one row at one cursor',
    async run() {
      const store = makeStore()
      const appended = await store.append({ streamId: 's1', rows: [row('a', '1'), row('a', '1')] })
      equal(cursorsOf(appended.rows), [1, 1], 'both occurrences name the stored row')
      equal((await store.read({ streamId: 's1', after: 0 })).rows.length, 1, 'one stored row')
    },
  },
  {
    name: 'an empty append stores nothing and keeps the cursor',
    async run() {
      const store = makeStore()
      await store.append({ streamId: 's1', rows: [row('a', '1')] })
      const empty = await store.append({ streamId: 's1', rows: [] })
      equal(empty.cursor, 1, 'cursor')
      equal(empty.rows.length, 0, 'rows')
    },
  },
  {
    name: 'a snapshot round-trips and the latest at or before a row is found',
    async run() {
      const store = makeStore()
      if (store.putSnapshot === undefined) return
      const snapshot = {
        streamId: 's1',
        fingerprint: 'f1',
        kind: 'start' as const,
        rowCursor: 4,
        position: 9,
        chunkCount: 9,
        state: { messageId: 'm1' },
      }
      await store.putSnapshot(snapshot)
      await store.putSnapshot({ ...snapshot, rowCursor: 8, position: 12 })
      equal(
        await store.snapshotAt?.({ streamId: 's1', fingerprint: 'f1', rowCursor: 4, position: 9 }),
        snapshot,
        'exact snapshot',
      )
      equal(
        (await store.latestSnapshot?.({ streamId: 's1', fingerprint: 'f1', atOrBeforeRow: 7 }))
          ?.rowCursor,
        4,
        'latest before 7',
      )
      equal(
        (await store.latestSnapshot?.({ streamId: 's1', fingerprint: 'f1', atOrBeforeRow: 99 }))
          ?.rowCursor,
        8,
        'latest before 99',
      )
      equal(
        await store.latestSnapshot?.({ streamId: 's1', fingerprint: 'other', atOrBeforeRow: 99 }),
        undefined,
        'another fingerprint',
      )
    },
  },
  {
    name: 'the latest snapshot stops before a row above the requested one',
    async run() {
      const store = makeStore()
      if (store.putSnapshot === undefined) return
      await store.putSnapshot({
        streamId: 's1',
        fingerprint: 'f1',
        kind: 'head',
        rowCursor: 1,
        position: 0,
        chunkCount: 0,
        state: { messageId: 'm1' },
      })
      await store.putSnapshot({
        streamId: 's1',
        fingerprint: 'f1',
        kind: 'start',
        rowCursor: 0,
        position: 0,
        chunkCount: 0,
        state: { messageId: 'm0' },
      })
      equal(
        (await store.latestSnapshot?.({ streamId: 's1', fingerprint: 'f1', atOrBeforeRow: 0 }))
          ?.rowCursor,
        0,
        'a row above zero is excluded at position zero',
      )
      equal(
        (await store.latestSnapshot?.({ streamId: 's1', fingerprint: 'f1', atOrBeforeRow: 1 }))
          ?.rowCursor,
        1,
        'the requested row is included',
      )
    },
  },
  {
    name: 'a snapshot is stored and returned by value',
    async run() {
      const store = makeStore()
      if (store.putSnapshot === undefined || store.snapshotAt === undefined) return
      const snapshot = {
        streamId: 's1',
        fingerprint: 'f1',
        rowCursor: 4,
        position: 9,
        chunkCount: 9,
        state: { streamed: [['text', ['one']]] } as { streamed: [string, string[]][] },
      }
      await store.putSnapshot(snapshot)
      snapshot.state.streamed[0]?.[1]?.push('two')
      const stored = await store.snapshotAt({
        streamId: 's1',
        fingerprint: 'f1',
        rowCursor: 4,
        position: 9,
      })
      equal(stored?.state, { streamed: [['text', ['one']]] }, 'the stored value')
      if (stored === undefined) throw new Error('no stored snapshot')
      const mutated = stored.state as { streamed: [string, string[]][] }
      mutated.streamed[0]?.[1]?.push('three')
      equal(
        (
          await store.snapshotAt({
            streamId: 's1',
            fingerprint: 'f1',
            rowCursor: 4,
            position: 9,
          })
        )?.state,
        { streamed: [['text', ['one']]] },
        'the value after a reader mutates it',
      )
    },
  },
  {
    name: 'message entries page in order and stop before a message id',
    async run() {
      const store = makeStore()
      if (store.putMessage === undefined) return
      for (const entry of [
        entryOf({ messageId: 'm1', rowCursor: 0, position: 0 }),
        entryOf({ messageId: 'm2', rowCursor: 4, position: 9 }),
        entryOf({ messageId: 'm3', rowCursor: 8, position: 12 }),
      ])
        await store.putMessage(entry)
      equal(
        (await store.messages?.({ streamId: 's1', fingerprint: 'f1', limit: 2 }))?.map(
          (entry) => entry.messageId,
        ),
        ['m2', 'm3'],
        'newest two',
      )
      equal(
        (
          await store.messages?.({ streamId: 's1', fingerprint: 'f1', limit: 2, before: 'm3' })
        )?.map((entry) => entry.messageId),
        ['m1', 'm2'],
        'two before m3',
      )
    },
  },
]
