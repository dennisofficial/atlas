import { expect, test } from 'bun:test'

import { RuntimeLeaseLostError } from '../../runtime'

import { type Backend, captured, draft, eventOf, threadOf } from './backends'

export const inboxTests = (backend: Backend): void => {
  test('keeps inbox entries until the atomic append consumes them', async () => {
    const runtime = backend.make()
    const thread = threadOf(`${backend.name}-inbox-atomic`)
    try {
      const id = await runtime.enqueue({ threadId: thread, draft: draft('go') })
      const lease = await runtime.claim(thread)
      expect((await lease.pending()).map((entry) => entry.id)).toEqual([id])

      const blocked = await captured(() =>
        lease.append({
          events: [eventOf({ threadId: thread, seq: 5, text: 'wrong seq' })],
          consumed: [id],
        }),
      )
      expect(blocked).toBeInstanceOf(RuntimeLeaseLostError)
      expect((await lease.pending()).map((entry) => entry.id)).toEqual([id])
      expect(await runtime.load(thread)).toEqual([])

      const missing = await captured(() =>
        lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'ok' })],
          consumed: [id + 7],
        }),
      )
      expect(missing).toBeInstanceOf(Error)
      expect((await lease.pending()).map((entry) => entry.id)).toEqual([id])

      await lease.append({
        events: [eventOf({ threadId: thread, seq: 1, text: 'ok' })],
        consumed: [id],
      })
      expect(await lease.pending()).toEqual([])
      expect(await runtime.load(thread)).toHaveLength(1)

      const again = await captured(() => lease.discard([id]))
      expect(again).toBeInstanceOf(Error)
      await lease.release()
    } finally {
      await runtime.close()
    }
  })

  test('discards pending input without appending it', async () => {
    const runtime = backend.make()
    const thread = threadOf(`${backend.name}-discard`)
    try {
      const first = await runtime.enqueue({ threadId: thread, draft: draft('one') })
      const second = await runtime.enqueue({ threadId: thread, draft: draft('two') })
      const lease = await runtime.claim(thread)
      await lease.discard([first])
      expect((await lease.pending()).map((entry) => entry.id)).toEqual([second])
      expect(await runtime.load(thread)).toEqual([])
      await lease.release()
    } finally {
      await runtime.close()
    }
  })

  test('roundtrips events in seq order and numbers inbox ids monotonically', async () => {
    const runtime = backend.make()
    const thread = threadOf(`${backend.name}-roundtrip`)
    try {
      const ids = [
        await runtime.enqueue({ threadId: thread, draft: draft('one') }),
        await runtime.enqueue({ threadId: thread, draft: draft('two') }),
        await runtime.enqueue({ threadId: thread, draft: draft('three') }),
      ]
      expect(ids).toEqual([1, 2, 3])

      const lease = await runtime.claim(thread)
      const pending = await lease.pending()
      expect(pending.map((entry) => entry.draft)).toEqual([
        draft('one'),
        draft('two'),
        draft('three'),
      ])

      await lease.append({
        events: [
          eventOf({ threadId: thread, seq: 1, text: 'a' }),
          eventOf({ threadId: thread, seq: 2, text: 'b' }),
        ],
        consumed: [ids[0] ?? 0, ids[1] ?? 0],
      })
      await lease.append({
        events: [eventOf({ threadId: thread, seq: 3, text: 'c' })],
        consumed: [ids[2] ?? 0],
      })
      await lease.release()

      const loaded = await runtime.load(thread)
      expect(loaded.map((event) => (event as { seq: number }).seq)).toEqual([1, 2, 3])
      expect(loaded.map((event) => (event as { text: string }).text)).toEqual(['a', 'b', 'c'])

      const reopened = backend.make()
      try {
        expect(await reopened.load(thread)).toHaveLength(3)
      } finally {
        await reopened.close()
      }
    } finally {
      await runtime.close()
    }
  })
}
