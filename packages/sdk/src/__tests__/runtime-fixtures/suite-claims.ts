import { expect, test } from 'bun:test'

import { RuntimeBusyError, RuntimeLeaseLostError } from '../../runtime'

import { type Backend, captured, draft, eventOf, sleep, threadOf } from './backends'

export const claimTests = (backend: Backend): void => {
  test('reads rows after a log sequence without reading from the start', async () => {
    const runtime = backend.make()
    const thread = threadOf(`${backend.name}-after`)
    try {
      const lease = await runtime.claim(thread)
      await lease.append({
        events: [
          eventOf({ threadId: thread, seq: 1, text: 'one' }),
          eventOf({ threadId: thread, seq: 2, text: 'two' }),
          eventOf({ threadId: thread, seq: 3, text: 'three' }),
        ],
        consumed: [],
      })
      await lease.release()
      const after = await runtime.loadAfter?.(thread, 1)
      expect(after?.map((row) => (row as { seq: number }).seq)).toEqual([2, 3])
      const limited = await runtime.loadAfter?.(thread, 1, 1)
      expect(limited?.map((row) => (row as { seq: number }).seq)).toEqual([2])
      expect(await runtime.loadAfter?.(thread, 3)).toEqual([])
    } finally {
      await runtime.close()
    }
  })

  test('keeps threads isolated', async () => {
    const runtime = backend.make()
    const left = threadOf(`${backend.name}-isolated-left`)
    const right = threadOf(`${backend.name}-isolated-right`)
    try {
      const leftId = await runtime.enqueue({ threadId: left, draft: draft('left') })
      const rightId = await runtime.enqueue({ threadId: right, draft: draft('right') })
      expect([leftId, rightId]).toEqual([1, 1])

      const lease = await runtime.claim(left)
      const pending = await lease.pending()
      expect(pending.map((entry) => entry.draft)).toEqual([draft('left')])
      await lease.release()

      expect(await runtime.load(right)).toEqual([])
    } finally {
      await runtime.close()
    }
  })

  test('refuses a second owner while the lease is alive', async () => {
    const runtime = backend.make()
    const thread = threadOf(`${backend.name}-busy`)
    try {
      const lease = await runtime.claim(thread)
      const failure = await captured(() => runtime.claim(thread))
      expect(failure).toBeInstanceOf(RuntimeBusyError)
      await lease.release()
      const second = await runtime.claim(thread)
      await second.release()
    } finally {
      await runtime.close()
    }
  })

  test('grants exactly one of two simultaneous claims', async () => {
    const runtime = backend.make()
    const thread = threadOf(`${backend.name}-race`)
    try {
      const results = await Promise.allSettled([runtime.claim(thread), runtime.claim(thread)])
      const granted = results.filter((result) => result.status === 'fulfilled')
      const refused = results.filter((result) => result.status === 'rejected')
      expect(granted).toHaveLength(1)
      expect(refused).toHaveLength(1)
      expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(RuntimeBusyError)
      const lease = (
        granted[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof runtime.claim>>>
      ).value
      await lease.release()
    } finally {
      await runtime.close()
    }
  })

  test('reclaims an expired lease and fences the stale owner', async () => {
    const thread = threadOf(`${backend.name}-expiry`)
    const stale = backend.make(150)
    const fresh = backend.make()
    try {
      const staleLease = await stale.claim(thread)
      await sleep(400)
      const freshLease = await fresh.claim(thread)

      expect(await captured(() => staleLease.renew())).toBeInstanceOf(RuntimeLeaseLostError)
      expect(await captured(() => staleLease.pending())).toBeInstanceOf(RuntimeLeaseLostError)
      expect(await captured(() => staleLease.discard([1]))).toBeInstanceOf(RuntimeLeaseLostError)
      expect(await captured(() => staleLease.release())).toBeUndefined()

      await freshLease.append({
        events: [eventOf({ threadId: thread, seq: 1, text: 'fresh' })],
        consumed: [],
      })
      expect(
        await captured(() =>
          staleLease.append({
            events: [eventOf({ threadId: thread, seq: 2, text: 'stale' })],
            consumed: [],
          }),
        ),
      ).toBeInstanceOf(RuntimeLeaseLostError)

      const fenced = await captured(() =>
        freshLease.append({
          events: [eventOf({ threadId: thread, seq: 3, text: 'gap' })],
          consumed: [],
        }),
      )
      expect(fenced).toBeInstanceOf(RuntimeLeaseLostError)
      expect(await fresh.load(thread)).toHaveLength(1)
      await freshLease.release()
    } finally {
      await stale.close()
      await fresh.close()
    }
  })
}
