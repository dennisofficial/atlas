import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import pg from 'pg'

import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  PG_CHANGE_CHANNEL,
  PG_WAKE_CHANNEL,
  sessionChangeSchema,
  type SessionChange,
} from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import type { ControlStorePort, ControlTx } from '../src/port'
import { PostgresControlStore } from '../src/postgres'
import { PROJECT, SESSION, T0, THREAD, USER } from '../src/testing/conformance/support'
import { InMemoryControlStore } from '../src/testing/memory'

const LATER = '2026-11-02T13:00:00.000Z'
const MARKER = 'marker'
const SILENT = { changes: [], wakes: 0 }
const ANNOUNCED = { changes: [{ sessionId: SESSION }], wakes: 0 }
const MISSING = 'missing'

type Heard = { changes: SessionChange[]; wakes: number }
type Rig = { store: ControlStorePort; takeHeard: () => Promise<Heard> }

const describePodWrites = (args: { name: string; rigOf: () => Rig }): void => {
  describe(`pod writes of the ${args.name} tx`, () => {
    let rig: Rig

    const inTx = <T>(work: (tx: ControlTx) => Promise<T>): Promise<T> => rig.store.transact(work)

    const effectOf = async (work: (tx: ControlTx) => Promise<unknown>) => {
      const readRow = () => inTx((tx) => tx.readSession({ sessionId: SESSION }))
      const before = Object.entries((await readRow()) ?? {})
      const answer = await inTx(work)
      const after = Object.entries((await readRow()) ?? {})
      const old = new Map<string, unknown>(before)
      const wrote = Object.fromEntries(after.filter(([key, value]) => old.get(key) !== value))
      return { answer, wrote, heard: await rig.takeHeard() }
    }

    beforeEach(async () => {
      rig = args.rigOf()
      await new ControlPlane({ store: rig.store, clock: () => T0 }).createSession({
        sessionId: SESSION,
        userId: USER,
        projectId: PROJECT,
        mainThreadId: THREAD,
      })
      await inTx(async (tx) => {
        const shape = { sessionId: SESSION, vcpus: 4, memoryGb: 8 }
        await tx.setSessionPodDesired({ ...shape, diskGb: 80, generation: 2 })
        await tx.setSessionPodApplied({ ...shape, generation: 2 })
        await tx.setSessionPodDesired({ ...shape, vcpus: 2, memoryGb: 4, generation: 3 })
        await tx.setSessionPodFailed({ sessionId: SESSION, generation: 3, error: 'old' })
        await tx.setSessionPodWaiting({ sessionId: SESSION, generation: 3, since: T0 })
      })
      await rig.takeHeard()
    })

    it('starts from a row with every pod size field set', async () => {
      expect(await inTx((tx) => tx.readSession({ sessionId: SESSION }))).toMatchObject({
        podDesiredVcpus: 2,
        podDesiredMemoryGb: 4,
        podDesiredDiskGb: 80,
        podSizeGeneration: 3,
        podActualVcpus: 4,
        podActualMemoryGb: 8,
        podAppliedGeneration: 2,
        podResizeError: 'old',
        podWaitingSince: T0,
      })
    })

    it('asks for a size, drops the error and the wait, and keeps the disk unless one is named', async () => {
      const size = { sessionId: SESSION, vcpus: 8, memoryGb: 64, generation: 4 }
      expect(await effectOf((tx) => tx.setSessionPodDesired(size))).toEqual({
        answer: true,
        wrote: {
          podDesiredVcpus: 8,
          podDesiredMemoryGb: 64,
          podSizeGeneration: 4,
          podResizeError: null,
          podWaitingSince: null,
        },
        heard: SILENT,
      })
      const cleared = await effectOf((tx) => tx.setSessionPodDesired({ ...size, diskGb: null }))
      expect(cleared.wrote).toEqual({ podDesiredDiskGb: null })
      const grown = await effectOf((tx) => tx.setSessionPodDesired({ ...size, diskGb: 120 }))
      expect(grown.wrote).toEqual({ podDesiredDiskGb: 120 })
      const unknown = await effectOf((tx) =>
        tx.setSessionPodDesired({ ...size, sessionId: MISSING, vcpus: 1 }),
      )
      expect(unknown).toEqual({ answer: false, wrote: {}, heard: SILENT })
    })

    it('applies a size to the current generation only', async () => {
      const size = { sessionId: SESSION, vcpus: 2, memoryGb: 4 }
      expect(await effectOf((tx) => tx.setSessionPodApplied({ ...size, generation: 2 }))).toEqual({
        answer: false,
        wrote: {},
        heard: SILENT,
      })
      expect(await effectOf((tx) => tx.setSessionPodApplied({ ...size, generation: 3 }))).toEqual({
        answer: true,
        wrote: {
          podActualVcpus: 2,
          podActualMemoryGb: 4,
          podAppliedGeneration: 3,
          podResizeError: null,
          podWaitingSince: null,
        },
        heard: SILENT,
      })
    })

    it('records a disk and nothing else', async () => {
      const recordDisk = (sessionId: string) =>
        effectOf((tx) => tx.setSessionPodDisk({ sessionId, diskGb: 120 }))
      expect(await recordDisk(MISSING)).toEqual({ answer: false, wrote: {}, heard: SILENT })
      expect(await recordDisk(SESSION)).toEqual({
        answer: true,
        wrote: { podDesiredDiskGb: 120 },
        heard: SILENT,
      })
    })

    it('fails the current generation only, and drops its wait', async () => {
      const fail = (generation: number) =>
        effectOf((tx) => tx.setSessionPodFailed({ sessionId: SESSION, generation, error: 'new' }))
      expect(await fail(2)).toEqual({ answer: false, wrote: {}, heard: SILENT })
      expect(await fail(3)).toEqual({
        answer: true,
        wrote: { podResizeError: 'new', podWaitingSince: null },
        heard: SILENT,
      })
    })

    it('moves and clears the wait of the current generation only', async () => {
      const wait = (write: { generation: number; since: string | null }) =>
        effectOf((tx) => tx.setSessionPodWaiting({ sessionId: SESSION, ...write }))
      expect(await wait({ generation: 2, since: LATER })).toEqual({
        answer: false,
        wrote: {},
        heard: SILENT,
      })
      expect(await wait({ generation: 3, since: LATER })).toEqual({
        answer: true,
        wrote: { podWaitingSince: LATER },
        heard: SILENT,
      })
      expect((await wait({ generation: 3, since: null })).wrote).toEqual({ podWaitingSince: null })
    })

    it('takes a wait once, by its generation and its start', async () => {
      const take = (wait: { generation: number; since: string }) =>
        effectOf((tx) => tx.takeSessionPodWait({ sessionId: SESSION, ...wait }))
      const refused = { answer: false, wrote: {}, heard: SILENT }
      expect(await take({ generation: 2, since: T0 })).toEqual(refused)
      expect(await take({ generation: 3, since: LATER })).toEqual(refused)
      expect(await take({ generation: 3, since: T0 })).toEqual({
        answer: true,
        wrote: { podWaitingSince: null },
        heard: SILENT,
      })
      expect(await take({ generation: 3, since: T0 })).toEqual(refused)
    })

    it('cancels a wait by settling the row on the size it is given', async () => {
      const cancel = (sessionId: string) =>
        effectOf((tx) =>
          tx.setSessionPodWaitCancelled({ sessionId, generation: 4, vcpus: 4, memoryGb: null }),
        )
      expect(await cancel(MISSING)).toEqual({ answer: false, wrote: {}, heard: SILENT })
      expect(await cancel(SESSION)).toEqual({
        answer: true,
        wrote: {
          podDesiredVcpus: 4,
          podDesiredMemoryGb: null,
          podDesiredDiskGb: null,
          podSizeGeneration: 4,
          podAppliedGeneration: 4,
          podResizeError: null,
          podWaitingSince: null,
        },
        heard: SILENT,
      })
    })

    it('parks with a wake, and announces each park change once', async () => {
      const park = (at: string) => effectOf((tx) => tx.parkPod({ sessionId: SESSION, at }))
      const fail = (parkedAt: string) =>
        effectOf((tx) => tx.failPodPark({ sessionId: SESSION, parkedAt, error: 'stuck' }))
      const clear = () => effectOf((tx) => tx.clearPodPark({ sessionId: SESSION }))

      expect(await park(T0)).toEqual({
        answer: { parkedAt: T0 },
        wrote: { podParkedAt: T0 },
        heard: { ...ANNOUNCED, wakes: 1 },
      })
      expect(await fail(LATER)).toEqual({ answer: false, wrote: {}, heard: SILENT })
      expect(await fail(T0)).toEqual({
        answer: true,
        wrote: { podParkError: 'stuck' },
        heard: ANNOUNCED,
      })
      expect((await park(LATER)).wrote).toEqual({ podParkedAt: LATER, podParkError: null })
      await fail(LATER)
      expect(await clear()).toEqual({
        answer: true,
        wrote: { podParkedAt: null, podParkError: null },
        heard: ANNOUNCED,
      })
      expect(await clear()).toEqual({ answer: false, wrote: {}, heard: SILENT })
    })

    it('refuses to park a session it does not know', async () => {
      const parked = inTx((tx) => tx.parkPod({ sessionId: MISSING, at: T0 }))
      await expect(parked).rejects.toThrow('unknown session missing')
      expect(await rig.takeHeard()).toEqual(SILENT)
    })
  })
}

const memoryRig = (): Rig => {
  const store = new InMemoryControlStore({ clock: () => T0 })
  let changes: SessionChange[] = []
  let wakesTaken = 0
  store.onChange((change) => changes.push(change))
  return {
    store,
    takeHeard: async () => {
      const wakes = store.wakeCount(SESSION)
      const heard = { changes, wakes: wakes - wakesTaken }
      changes = []
      wakesTaken = wakes
      return heard
    },
  }
}

describePodWrites({ name: 'memory', rigOf: memoryRig })

describe('on postgres', () => {
  const testDb = useTestDatabase()
  let listener: pg.Client | undefined
  let heard: Heard = { changes: [], wakes: 0 }
  let handleMarker = (): void => undefined

  beforeAll(async () => {
    listener = new pg.Client(testDb().url)
    listener.on('notification', ({ channel, payload = '' }) => {
      if (channel === PG_WAKE_CHANNEL) {
        if (payload === SESSION) heard.wakes += 1
        return
      }
      const change = sessionChangeSchema.parse(JSON.parse(payload))
      if (change.sessionId === MARKER) return handleMarker()
      heard.changes.push(change)
    })
    await listener.connect()
    await listener.query(`LISTEN ${PG_WAKE_CHANNEL}; LISTEN ${PG_CHANGE_CHANNEL}`)
  })

  afterAll(async () => {
    await listener?.end()
  })

  const postgresRig = (): Rig => {
    const store = new PostgresControlStore(testDb().db)
    return {
      store,
      takeHeard: async () => {
        const marked = new Promise<void>((resolve) => {
          handleMarker = resolve
        })
        await store.transact((tx) => tx.announce({ sessionId: MARKER }))
        await marked
        const taken = heard
        heard = { changes: [], wakes: 0 }
        return taken
      },
    }
  }

  describePodWrites({ name: 'postgres', rigOf: postgresRig })
})
