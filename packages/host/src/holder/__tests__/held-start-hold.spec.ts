import { describe, expect, it } from 'bun:test'
import { START_HOLD_MS } from '@dltech/atlas-core'

import { flushUntil, makeRig, seedSession, SESSION, type HolderRig } from './holder-rig'

const SWEEP_MS = 5_000
const HOLD_UNTIL = new Date(START_HOLD_MS).toISOString()

const leaseOf = (rig: HolderRig) => rig.plane.currentLease({ sessionId: SESSION })

const idleReleased = async (rig: HolderRig): Promise<boolean> =>
  (await rig.events()).some((event) => event.type === 'idle-released')

const releasedWithin = (rig: HolderRig): Promise<boolean> =>
  flushUntil({
    check: async () => (await leaseOf(rig)).lease.holderHostId === null,
    attempts: 40,
    advanceMs: 60_000,
    clock: rig.clock,
  })

const placedStartHold = async (rig: HolderRig): Promise<void> => {
  await rig.plane.revoke({
    sessionId: SESSION,
    wantsHolder: true,
    holdUntil: HOLD_UNTIL,
  })
}

describe('a start press holds the lease', () => {
  it('keeps the pod up through the hold window and releases it when the window ends', async () => {
    const rig = await makeRig({ sweepMs: SWEEP_MS })
    await seedSession(rig)
    await placedStartHold(rig)

    await rig.holder.start()
    await rig.flush()

    expect(rig.holder.heldIds()).toContain(SESSION)
    expect(await idleReleased(rig)).toBe(false)
    expect(rig.clock.now()).toBeLessThan(START_HOLD_MS)

    expect(await releasedWithin(rig)).toBe(true)
    expect(rig.clock.now()).toBeGreaterThanOrEqual(START_HOLD_MS)
  }, 20_000)

  it('releases when the hold ends even while the shell count hangs', async () => {
    const shells = { asked: 0 }
    const rig = await makeRig({
      sweepMs: SWEEP_MS,
      runningShells: () => {
        shells.asked += 1
        return new Promise<number>(() => {})
      },
    })
    await seedSession(rig)
    await placedStartHold(rig)

    await rig.holder.start()
    await rig.flush()
    expect(rig.holder.heldIds()).toContain(SESSION)

    rig.clock.advance(START_HOLD_MS - 1_000)
    await rig.flush()
    expect(shells.asked).toBeGreaterThan(0)
    expect(rig.holder.heldIds()).toContain(SESSION)
    expect((await leaseOf(rig)).lease.holderHostId).not.toBeNull()

    rig.clock.advance(1_000)
    await rig.flush()

    expect(
      await flushUntil({
        check: async () => (await leaseOf(rig)).lease.holderHostId === null,
        attempts: 100,
        advanceMs: 0,
        clock: rig.clock,
      }),
    ).toBe(true)
    expect(rig.clock.now()).toBe(START_HOLD_MS)
  }, 20_000)

  it('releases a start with no hold at once', async () => {
    const rig = await makeRig({ sweepMs: SWEEP_MS })
    await seedSession(rig)

    await rig.holder.start()
    await rig.flush()

    expect(await releasedWithin(rig)).toBe(true)
    expect(rig.clock.now()).toBeLessThan(START_HOLD_MS)
  }, 20_000)

  it('clears the hold when a message starts the turn, so the pod is not kept five minutes', async () => {
    const rig = await makeRig({ sweepMs: SWEEP_MS })
    await seedSession(rig)
    await placedStartHold(rig)

    await rig.holder.start()
    await rig.post('hello')
    await rig.wake()

    const answered = await flushUntil({
      check: async () => (await rig.events()).some((event) => event.type === 'assistant-said'),
      attempts: 50,
      advanceMs: 1_000,
      clock: rig.clock,
    })
    expect(answered).toBe(true)
    expect((await leaseOf(rig)).lease.holdUntil).toBeNull()

    expect(await releasedWithin(rig)).toBe(true)
    expect(rig.clock.now()).toBeLessThan(START_HOLD_MS)
  }, 20_000)
})
