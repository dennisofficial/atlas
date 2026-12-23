import { expect, test } from 'bun:test'

import { checkpointWriterOf } from '../durable-checkpoint'

test('a write with nothing pending does not block the next write', async () => {
  const saved: number[] = []
  const writer = checkpointWriterOf({
    read: async () => undefined,
    write: async (cursor) => {
      saved.push(cursor)
    },
  })
  await writer.write()
  writer.remember(3)
  await writer.write()
  expect(saved).toEqual([3])
  expect(writer.pending()).toBeUndefined()
})

test('a failed write stays pending and the next write retries it', async () => {
  let failures = 1
  const saved: number[] = []
  const writer = checkpointWriterOf({
    read: async () => undefined,
    write: async (cursor) => {
      if (failures > 0) {
        failures -= 1
        throw new Error('disk full')
      }
      saved.push(cursor)
    },
  })
  writer.remember(5)
  await writer.write().catch(() => undefined)
  expect(writer.pending()).toBe(5)
  expect(writer.failure()).toBeInstanceOf(Error)
  await writer.write()
  expect(saved).toEqual([5])
  expect(writer.pending()).toBeUndefined()
  expect(writer.failure()).toBeUndefined()
})

test('a cursor remembered during a write is saved by the same write', async () => {
  const saved: number[] = []
  let release = (): void => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const writer = checkpointWriterOf({
    read: async () => undefined,
    write: async (cursor) => {
      if (saved.length === 0) await gate
      saved.push(cursor)
    },
  })
  writer.remember(1)
  const first = writer.write()
  writer.remember(2)
  release()
  await first
  expect(saved).toEqual([1, 2])
  expect(writer.pending()).toBeUndefined()
})
