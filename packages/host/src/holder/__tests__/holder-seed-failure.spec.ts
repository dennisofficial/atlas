import { describe, expect, it } from 'bun:test'

import { EMessageOrigin, spawnFileOfText, type RecordEvent } from '@dltech/atlas-core'

import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const FILES = [spawnFileOfText({ path: 'plan.md', text: 'the plan' })]
const DISK_FULL = 'the sandbox disk is full (ENOSPC)'
const CLAIM_CAP = 30

const leaseOf = async (rig: HolderRig) =>
  (await rig.plane.currentLease({ sessionId: SESSION })).lease

const typesOf = async (rig: HolderRig): Promise<string[]> =>
  (await rig.events()).map((event) => event.type)

const countOf = async (rig: HolderRig, type: string): Promise<number> =>
  (await typesOf(rig)).filter((each) => each === type).length

const postWithFiles = (rig: HolderRig) =>
  rig.plane.post({
    sessionId: SESSION,
    kind: 'message',
    payload: JSON.stringify({ text: 'read the plan', via: EMessageOrigin.PeerAgent, files: FILES }),
  })

const capClaims = (rig: HolderRig): void => {
  let claimed = 0
  const claimNext = rig.plane.claimNext.bind(rig.plane)
  rig.plane.claimNext = async (params) => {
    const batch = await claimNext(claimed >= CLAIM_CAP ? { ...params, limit: 0 } : params)
    claimed += batch.leases.length
    return batch
  }
}

const preparedRigWithFullDisk = async (): Promise<HolderRig> => {
  let full = false
  const rig = await makeRig({
    sweepMs: 5_000,
    placeContextFiles: async () => {
      if (full) throw new Error(DISK_FULL)
      return { written: FILES.length, refused: [] }
    },
  })
  capClaims(rig)
  await seedSession(rig)
  await rig.holder.start()
  await postWithFiles(rig)
  await rig.wake()
  const released = await flushUntil({
    check: async () =>
      (await countOf(rig, 'assistant-said')) === 1 && rig.holder.heldIds().length === 0,
    clock: rig.clock,
    advanceMs: 2_000,
    attempts: 400,
  })
  if (!released) throw new Error('the first turn never answered and released')
  full = true
  return rig
}

const flushWithoutTime = async (rig: HolderRig): Promise<void> => {
  for (let flush = 0; flush < 200; flush += 1) await rig.flush()
}

describe('SessionHolder attached files on a full disk', () => {
  it('backs off instead of reclaiming a prepared session at once when its files fail to place again', async () => {
    const rig = await preparedRigWithFullDisk()
    await rig.post('continue')
    await rig.wake()
    await flushWithoutTime(rig)

    expect(await countOf(rig, 'workspace-prepare-failed')).toBe(1)
    expect((await leaseOf(rig)).retryAfter).not.toBeNull()
  }, 20_000)

  it('gives up with the placement reason after the start attempts run out', async () => {
    const rig = await preparedRigWithFullDisk()
    await rig.post('continue')
    await rig.wake()
    const gaveUp = await flushUntil({
      check: async () => (await typesOf(rig)).includes('session-start-failed'),
      clock: rig.clock,
      advanceMs: 30_000,
      attempts: 400,
    })
    expect(gaveUp).toBe(true)
    const triesBeforeGivingUp = await countOf(rig, 'workspace-prepare-failed')
    rig.clock.advance(120_000)
    await flushWithoutTime(rig)

    const record = await rig.plane.readEvents({
      threadId: THREAD_ID,
      afterSeq: 0,
      limit: 1_000,
      visible: false,
    })
    const failure = record.events.find(
      (event): event is Extract<RecordEvent, { type: 'session-start-failed' }> =>
        event.type === 'session-start-failed',
    )
    expect(failure?.reason).toContain(DISK_FULL)
    expect(triesBeforeGivingUp).toBeLessThanOrEqual(5)
    expect(await countOf(rig, 'workspace-prepare-failed')).toBe(triesBeforeGivingUp)
    expect(await leaseOf(rig)).toMatchObject({ holderHostId: null, wantsHolder: false })
  }, 30_000)
})
