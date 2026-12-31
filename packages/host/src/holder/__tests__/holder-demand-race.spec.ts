import { describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'

import { HolderDemand } from '../holder-demand'
import { FakeBus, FakeClock, SESSION, THREAD } from './rig-fakes'

const FIRST_HOST = 1
const SECOND_HOST = 2

const planeWithIdleSession = async (): Promise<{
  plane: ControlPlane
  store: InMemoryControlStore
}> => {
  const store = new InMemoryControlStore()
  const plane = new ControlPlane({ store })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  return { plane, store }
}

const demandOn = (plane: ControlPlane): HolderDemand =>
  new HolderDemand({
    plane,
    bus: new FakeBus(),
    timers: new FakeClock(),
    holds: () => false,
    draining: () => false,
    onReconcile: () => undefined,
    terminal: undefined,
    panel: undefined,
    log: undefined,
  })

const pausedAfterFirstRead = (
  plane: ControlPlane,
): { plane: ControlPlane; readDone: Promise<void>; resume(): void } => {
  const read = Promise.withResolvers<void>()
  const gate = Promise.withResolvers<void>()
  let reads = 0
  const paused: ControlPlane = Object.create(plane)
  paused.currentLease = async (params) => {
    const current = await plane.currentLease(params)
    reads += 1
    if (reads > 1) return current
    read.resolve()
    await gate.promise
    return current
  }
  return { plane: paused, readDone: read.promise, resume: () => gate.resolve() }
}

describe('two hosts answering one open panel', () => {
  it('leaves the session with the host that claimed it while the other was still deciding', async () => {
    const { plane, store } = await planeWithIdleSession()
    const slow = pausedAfterFirstRead(plane)
    const late = demandOn(slow.plane).requestHolder(SESSION)
    await slow.readDone

    expect(await demandOn(plane).requestHolder(SESSION)).toBe(true)
    store.markHostPresent(FIRST_HOST)
    const granted = await plane.grant({ sessionId: SESSION, hostId: FIRST_HOST })
    slow.resume()

    expect(await late).toBe(false)
    expect((await plane.currentLease({ sessionId: SESSION })).lease).toMatchObject({
      holderHostId: FIRST_HOST,
      epoch: granted.epoch,
    })
  })

  it('asks again when the lease moved but nobody holds the session', async () => {
    const { plane, store } = await planeWithIdleSession()
    const slow = pausedAfterFirstRead(plane)
    const late = demandOn(slow.plane).requestHolder(SESSION)
    await slow.readDone

    store.markHostPresent(SECOND_HOST)
    await plane.grant({ sessionId: SESSION, hostId: SECOND_HOST })
    await plane.revoke({ sessionId: SESSION, wantsHolder: false })
    slow.resume()

    expect(await late).toBe(true)
    expect((await plane.currentLease({ sessionId: SESSION })).lease).toMatchObject({
      holderHostId: null,
      wantsHolder: true,
    })
  })
})
