import { expect, test } from 'bun:test'

import { eventStoreContract } from '../contract'
import { kvEventStore, type KvEventStoreClient } from '../kv'
import { memoryEventStore } from '../memory'
import type { RemoteEventStore } from '../port'

const memoryKv = (): KvEventStoreClient => {
  const values = new Map<string, string>()
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value)
    },
    list: async ({ prefix, startAfter, limit }) =>
      [...values.keys()]
        .filter((key) => key.startsWith(prefix) && (startAfter === undefined || key > startAfter))
        .sort()
        .slice(0, limit ?? 1000),
  }
}

test('the conformance kit accepts a primitive-only port implementation', async () => {
  const makeStore = (): RemoteEventStore => {
    const inner = memoryEventStore()
    return { append: (args) => inner.append(args), read: (args) => inner.read(args) }
  }
  for (const conformance of eventStoreContract(makeStore)) await conformance.run()
})

test('the conformance kit accepts a store that keeps a cursor but no head call', async () => {
  const makeStore = (): RemoteEventStore => {
    const inner = memoryEventStore()
    return {
      append: (args) => inner.append(args),
      read: (args) => inner.read(args),
      putSnapshot: (snapshot) => inner.putSnapshot?.(snapshot) ?? Promise.resolve(),
      snapshotAt: async (query) => await inner.snapshotAt?.(query),
      latestSnapshot: async (query) => await inner.latestSnapshot?.(query),
      putMessage: (entry) => inner.putMessage?.(entry) ?? Promise.resolve(),
      messages: async (query) => (await inner.messages?.(query)) ?? [],
    }
  }
  for (const conformance of eventStoreContract(makeStore)) await conformance.run()
})

test('the conformance kit covers the KV adapter', async () => {
  for (const conformance of eventStoreContract(() => kvEventStore({ client: memoryKv() })))
    await conformance.run()
})

test('the documentation can register its conformance cases', () => {
  const registered: string[] = []
  const run = (name: string, _body: () => Promise<void>): void => {
    registered.push(name)
  }
  const myEventStore = memoryEventStore
  expect(() => {
    for (const conformance of eventStoreContract(() => myEventStore()))
      run(conformance.name, conformance.run)
  }).not.toThrow()
  expect(registered.length).toBeGreaterThan(0)
})
