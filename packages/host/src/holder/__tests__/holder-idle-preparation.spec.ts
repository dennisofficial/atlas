import { describe, expect, it } from 'bun:test'

import { flushUntil, makeRig, seedSession } from './holder-rig'

const countOf = async (args: {
  rig: Awaited<ReturnType<typeof makeRig>>
  type: string
}): Promise<number> => (await args.rig.events()).filter((event) => event.type === args.type).length

const saidBy =
  (type: string) =>
  (event: unknown): boolean =>
    typeof event === 'object' && event !== null && (event as { type?: unknown }).type === type

describe('the final observation before an idle release', () => {
  it('serves the next input while it waits, and releases only once it is ready', async () => {
    let armed = false
    let gated = false
    let open!: () => void
    const gate = new Promise<void>((resolve) => (open = resolve))
    const rig = await makeRig({
      script: [{ text: 'one' }, { text: 'two' }],
      watchedRepos: async () => {
        if (!armed) return []
        gated = true
        await gate
        return []
      },
    })
    await seedSession(rig)
    const originalAppend = rig.plane.append.bind(rig.plane)
    rig.plane.append = (async (params: Parameters<typeof originalAppend>[0]) => {
      if (params.events.some(saidBy('assistant-said'))) armed = true
      return originalAppend(params)
    }) as typeof rig.plane.append
    try {
      await rig.holder.start()
      await rig.post('hello')
      await rig.wake()
      const answered = await flushUntil({
        check: async () => (await countOf({ rig, type: 'assistant-said' })) === 1,
        clock: rig.clock,
        advanceMs: 2_000,
        attempts: 200,
      })
      expect(answered).toBe(true)
      expect(
        await flushUntil({
          check: async () => gated,
          clock: rig.clock,
          advanceMs: 2_000,
          attempts: 50,
        }),
      ).toBe(true)

      await rig.post('second')
      await rig.wake()
      const served = await flushUntil({
        check: async () => (await countOf({ rig, type: 'assistant-said' })) === 2,
        clock: rig.clock,
        advanceMs: 2_000,
        attempts: 200,
      })

      expect(served).toBe(true)
      expect(gated).toBe(true)
      expect(rig.runtimes[0]?.released).toBe(false)
      expect(rig.holder.heldIds().length).toBe(1)
    } finally {
      open()
    }

    const released = await flushUntil({
      check: () => rig.holder.heldIds().length === 0,
      clock: rig.clock,
      advanceMs: 2_000,
      attempts: 200,
    })
    expect(released).toBe(true)
    expect(rig.runtimes[0]?.released).toBe(true)
  }, 15_000)
})
