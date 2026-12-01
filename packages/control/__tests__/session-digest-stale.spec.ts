import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  ETurnCause,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ControlPlane } from '../src'
import { InMemoryControlStore } from '../src/testing/memory'

const NOW = '2026-12-01T00:00:00.000Z'
const USER = 'user-a'
const STALE_KEY = 'a-fold-key-from-another-deploy'
const SESSIONS = 40
const TURNS = 200

const turnsOf = (): RecordEventBody[] =>
  Array.from({ length: TURNS }, (_, turn) => ({
    type: 'turn-started',
    turnId: `turn-${turn}`,
    cause: ETurnCause.Input,
  }))

const seededPlane = async (): Promise<ControlPlane> => {
  const store = new InMemoryControlStore({ clock: () => NOW })
  const plane = new ControlPlane({ store, clock: () => NOW })
  const sessionIds: string[] = []
  for (let index = 0; index < SESSIONS; index += 1) {
    const sessionId = `cold-${index}`
    const threadId = `${sessionId}-thread`
    sessionIds.push(sessionId)
    await plane.createSession({
      sessionId,
      userId: USER,
      projectId: 'project-1',
      mainThreadId: threadId,
    })
    const lease = await plane.grant({ sessionId, hostId: 100 + index })
    const bodies = turnsOf()
    for (let page = 0; page < bodies.length; page += 50) {
      const outcome = await plane.append({
        threadId,
        epoch: lease.epoch,
        events: chainEvents({
          threadId: toThreadId(threadId),
          runId: toRunId('run-1'),
          epoch: lease.epoch,
          at: NOW,
          bodies: bodies.slice(page, page + 50),
          from: await plane.head({ threadId }),
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
    }
  }
  await store.transact(async (tx) => {
    for (const sessionId of sessionIds) {
      const view = await tx.readSessionView(sessionId)
      if (view === undefined) throw new Error(`no view for ${sessionId}`)
      await tx.writeSessionView({ ...view, foldKey: STALE_KEY })
    }
  })
  return plane
}

describe('a list whose every stored view is stale', () => {
  it('answers at once with no view and catches every session up afterwards', async () => {
    const plane = await seededPlane()
    const list = () => plane.listSessionDigests({ userId: USER, limit: 100, withView: true })

    const digests = await list()
    expect(digests).toHaveLength(SESSIONS)
    expect(digests.filter((digest) => digest.view === null)).toHaveLength(SESSIONS)

    await plane.viewCatchUpIdle()
    const caughtUp = await list()
    expect(caughtUp.every((digest) => digest.view !== null)).toBe(true)
  })
})
