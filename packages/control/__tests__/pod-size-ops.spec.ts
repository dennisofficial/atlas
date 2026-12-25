import { beforeEach, describe, expect, it } from 'bun:test'

import type { SessionChange } from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import { PROJECT, SESSION, T0, THREAD, USER } from '../src/testing/conformance/support'
import { InMemoryControlStore } from '../src/testing/memory'

const LATER = '2026-11-02T13:00:00.000Z'
const MISSING = 'missing'
const ANNOUNCED = { changes: [{ sessionId: SESSION }], wakes: 0 }
const SILENT = { changes: [], wakes: 0 }
const REFUSED = { answer: false, wrote: {}, heard: SILENT }

describe('pod size operations of the control plane', () => {
  let store: InMemoryControlStore
  let plane: ControlPlane
  let changes: SessionChange[]

  const effectOf = async (work: () => Promise<unknown>) => {
    const before = new Map<string, unknown>(
      Object.entries((await plane.readSession({ sessionId: SESSION })) ?? {}),
    )
    const wakesBefore = store.wakeCount(SESSION)
    changes = []
    const answer = await work()
    const after = Object.entries((await plane.readSession({ sessionId: SESSION })) ?? {})
    return {
      answer,
      wrote: Object.fromEntries(after.filter(([key, value]) => before.get(key) !== value)),
      heard: { changes, wakes: store.wakeCount(SESSION) - wakesBefore },
    }
  }

  beforeEach(async () => {
    changes = []
    store = new InMemoryControlStore({ clock: () => T0 })
    store.onChange((change) => changes.push(change))
    plane = new ControlPlane({ store, clock: () => T0 })
    await plane.createSession({
      sessionId: SESSION,
      userId: USER,
      projectId: PROJECT,
      mainThreadId: THREAD,
    })
    await plane.recordPodDesired({ sessionId: SESSION, vcpus: 4, memoryGb: 8, diskGb: 80 })
    await plane.recordPodApplied({ sessionId: SESSION, vcpus: 4, memoryGb: 8, generation: 1 })
    await plane.recordPodDesired({ sessionId: SESSION, vcpus: 2, memoryGb: 4 })
    await plane.recordPodWaiting({ sessionId: SESSION, generation: 2, since: T0 })
  })

  it('asks for a size under the next generation, keeps the disk and announces once', async () => {
    const asked = await effectOf(() =>
      plane.recordPodDesired({ sessionId: SESSION, vcpus: 8, memoryGb: 64 }),
    )
    expect(asked).toEqual({
      answer: 3,
      wrote: {
        podDesiredVcpus: 8,
        podDesiredMemoryGb: 64,
        podSizeGeneration: 3,
        podWaitingSince: null,
      },
      heard: ANNOUNCED,
    })
    expect((await plane.readSession({ sessionId: SESSION }))?.podDesiredDiskGb).toBe(80)
  })

  it('drops the disk of a failed resize unless the next one names a disk', async () => {
    const failThenAsk = async (args: { generation: number; diskGb?: number }) => {
      const { generation, ...disk } = args
      await plane.recordPodFailed({ sessionId: SESSION, generation, error: 'refused' })
      return effectOf(() =>
        plane.recordPodDesired({ sessionId: SESSION, vcpus: 2, memoryGb: 4, ...disk }),
      )
    }
    expect((await failThenAsk({ generation: 2, diskGb: 120 })).wrote).toEqual({
      podDesiredDiskGb: 120,
      podSizeGeneration: 3,
      podResizeError: null,
    })
    expect((await failThenAsk({ generation: 3 })).wrote).toEqual({
      podDesiredDiskGb: null,
      podSizeGeneration: 4,
      podResizeError: null,
    })
  })

  it('refuses to size, or to stop the wait of, a session it does not know', async () => {
    const sized = plane.recordPodDesired({ sessionId: MISSING, vcpus: 2, memoryGb: 4 })
    await expect(sized).rejects.toThrow('unknown session missing')
    const cancelled = plane.cancelPodWait({ sessionId: MISSING })
    await expect(cancelled).rejects.toThrow('unknown session missing')
  })

  it('announces an applied size, and stays silent for a superseded one', async () => {
    const apply = (generation: number) =>
      effectOf(() =>
        plane.recordPodApplied({ sessionId: SESSION, vcpus: 2, memoryGb: 4, generation }),
      )
    expect(await apply(1)).toEqual(REFUSED)
    expect(await apply(2)).toEqual({
      answer: true,
      wrote: {
        podActualVcpus: 2,
        podActualMemoryGb: 4,
        podAppliedGeneration: 2,
        podWaitingSince: null,
      },
      heard: ANNOUNCED,
    })
  })

  it('announces a wait, and stays silent for a superseded one', async () => {
    const wait = (generation: number) =>
      effectOf(() => plane.recordPodWaiting({ sessionId: SESSION, generation, since: LATER }))
    expect(await wait(1)).toEqual(REFUSED)
    expect(await wait(2)).toEqual({
      answer: true,
      wrote: { podWaitingSince: LATER },
      heard: ANNOUNCED,
    })
  })

  it('cancels a wait back to the applied size once', async () => {
    const cancel = () => effectOf(() => plane.cancelPodWait({ sessionId: SESSION }))
    expect(await cancel()).toEqual({
      answer: true,
      wrote: {
        podDesiredVcpus: 4,
        podDesiredMemoryGb: 8,
        podDesiredDiskGb: null,
        podSizeGeneration: 3,
        podAppliedGeneration: 3,
        podWaitingSince: null,
      },
      heard: ANNOUNCED,
    })
    expect(await cancel()).toEqual(REFUSED)
  })

  it('claims a wait once, by its generation and its start', async () => {
    const claim = (wait: { generation: number; since: string }) =>
      effectOf(() => plane.claimPodWait({ sessionId: SESSION, ...wait }))
    expect(await claim({ generation: 1, since: T0 })).toEqual(REFUSED)
    expect(await claim({ generation: 2, since: LATER })).toEqual(REFUSED)
    expect(await claim({ generation: 2, since: T0 })).toEqual({
      answer: true,
      wrote: { podWaitingSince: null },
      heard: ANNOUNCED,
    })
    expect(await claim({ generation: 2, since: T0 })).toEqual(REFUSED)
  })

  it('announces a recorded disk, and stays silent for a session it does not know', async () => {
    const recordDisk = (sessionId: string) =>
      effectOf(() => plane.recordPodDisk({ sessionId, diskGb: 120 }))
    expect(await recordDisk(MISSING)).toEqual(REFUSED)
    expect(await recordDisk(SESSION)).toEqual({
      answer: true,
      wrote: { podDesiredDiskGb: 120 },
      heard: ANNOUNCED,
    })
  })

  it('announces a failed resize, and stays silent for a superseded one', async () => {
    const fail = (generation: number) =>
      effectOf(() => plane.recordPodFailed({ sessionId: SESSION, generation, error: 'refused' }))
    expect(await fail(1)).toEqual(REFUSED)
    expect(await fail(2)).toEqual({
      answer: true,
      wrote: { podResizeError: 'refused', podWaitingSince: null },
      heard: ANNOUNCED,
    })
  })
})
