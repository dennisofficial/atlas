import { describe, expect, it } from 'bun:test'

import {
  EAgentStatus,
  EShellStatus,
  EStopCause,
  inboxEventOf,
  stopCauseOf,
} from '@dltech/atlas-core'

import { flushUntil, SESSION, THREAD_ID } from './holder-rig'
import {
  backgroundShellStep,
  CHILD_WAITING,
  eventsIn,
  ofType,
  said,
  settleFor,
  slowKillsOnPod,
  spawnStep,
  until,
  waitRigOf,
  type ProbeState,
} from '../crew/__tests__/child-shell-wait-rig'

const PARENT_DONE = 'ARCHIVE-SLOW-KILL parent done'
const SLOW_KILL_MS = 8_000

describe('archiving a session whose idle sub-agent holds a shell killed slowly', () => {
  it('waits out the slow kill instead of handing the session back', async () => {
    const state: ProbeState = { crew: undefined, agentId: undefined }
    const rig = await waitRigOf({
      state,
      parent: [spawnStep, { text: PARENT_DONE }],
      child: [backgroundShellStep('bg'), { text: CHILD_WAITING }],
    })
    await rig.post('spawn the worker')
    await rig.wake()
    const started = await until({
      rig,
      check: async () =>
        state.agentId !== undefined &&
        said(await eventsIn({ rig, threadId: state.agentId }), CHILD_WAITING) &&
        said(await eventsIn({ rig, threadId: THREAD_ID }), PARENT_DONE),
    })
    expect(started).toBe(true)
    if (state.agentId === undefined) throw new Error('the parent never spawned the child')
    const childId = state.agentId as string

    slowKillsOnPod({ rig, clock: rig.clock, delayMs: SLOW_KILL_MS })
    await rig.plane.setSessionArchived({
      sessionId: SESSION,
      archivedAt: new Date(rig.clock.now()).toISOString(),
    })
    await rig.wake()
    for (let index = 0; index < 100; index += 1)
      await new Promise((resolve) => setTimeout(resolve, 0))

    const released = await flushUntil({
      check: async () => {
        const { lease } = await rig.plane.currentLease({ sessionId: SESSION })
        return lease.holderHostId === null && !lease.wantsHolder
      },
      attempts: 100,
      clock: rig.clock,
      advanceMs: SLOW_KILL_MS + 2_000,
    })
    expect(released).toBe(true)
    await settleFor(rig)

    const stopsLeft = (
      await rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })
    ).filter((entry) => entry.consumedSeq === null && stopCauseOf(entry) === EStopCause.Archive)
    expect(stopsLeft).toEqual([])
    expect(
      ofType(await eventsIn({ rig, threadId: childId }), 'background-shell-ended'),
    ).toMatchObject([{ status: EShellStatus.Killed }])
    const ended = (
      await rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })
    ).flatMap((entry) => {
      const read = inboxEventOf(entry.payload)
      return read.ok && read.event.type === 'agent-ended' && read.event.agentId === childId
        ? [read.event]
        : []
    })
    expect(ended).toMatchObject([{ status: EAgentStatus.Stopped }])
  }, 30_000)
})
