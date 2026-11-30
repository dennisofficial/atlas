import { describe, expect, it } from 'bun:test'

import { flushUntil, makeRig, seedSession } from './holder-rig'

describe('SessionHolder with a slow panel hold lookup', () => {
  it('starts the first turn without waiting for the lookup', async () => {
    const rig = await makeRig({})
    await seedSession(rig)
    rig.bus.panelHoldMs = () => new Promise<number>(() => undefined)
    await rig.holder.start()
    await rig.post('hello')
    await rig.wake()

    const answered = await flushUntil({
      check: async () =>
        (await rig.events()).filter((event) => event.type === 'assistant-said').length === 1,
      clock: rig.clock,
      advanceMs: 2_000,
      attempts: 200,
    })
    expect(answered).toBe(true)
  }, 15_000)
})
