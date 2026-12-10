import { describe, expect, it } from 'bun:test'

import { EStopCause, stopCauseOf } from '@dltech/atlas-core'

import { flushUntil, SESSION, type HolderRig } from './holder-rig'
import {
  backgroundShellStep,
  CHILD_WAITING,
  drainPastCap,
  eventsIn,
  freshDaemon,
  ofType,
  said,
  settleFor,
  spawnStep,
  until,
  waitRigOf,
  type ProbeState,
} from '../crew/__tests__/child-shell-wait-rig'

const PARENT_DONE = 'ARCHIVE-DRAINED-CHILD parent done'
const CHILD_FINAL = 'ARCHIVE-DRAINED-CHILD the job finished'

const childAnswers = async (args: { rig: HolderRig; childId: string }): Promise<number> =>
  ofType(await eventsIn({ rig: args.rig, threadId: args.childId }), 'assistant-said').length

const archiveStopsLeft = async (rig: HolderRig): Promise<number> =>
  (await rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })).filter(
    (entry) => entry.consumedSeq === null && stopCauseOf(entry) === EStopCause.Archive,
  ).length

describe('a drained sub-agent that finished its turn holding a shell, then archived', () => {
  it('settles without a child model call and releases the session', async () => {
    const state: ProbeState = { crew: undefined, agentId: undefined }
    const a = await waitRigOf({
      state,
      parent: [spawnStep, { text: PARENT_DONE }],
      child: [backgroundShellStep('bg'), { text: CHILD_WAITING }, { text: CHILD_FINAL }],
    })
    await a.post('spawn the worker')
    await a.wake()
    const started = await until({
      rig: a,
      check: async () =>
        state.agentId !== undefined &&
        said(await eventsIn({ rig: a, threadId: state.agentId }), CHILD_WAITING),
    })
    expect(started).toBe(true)
    if (state.agentId === undefined) throw new Error('the parent never spawned the child')
    const childId = state.agentId
    expect(await childAnswers({ rig: a, childId })).toBe(1)

    await drainPastCap(a)
    await a.plane.setSessionArchived({
      sessionId: SESSION,
      archivedAt: new Date(a.clock.now()).toISOString(),
    })

    const b = await waitRigOf({
      state,
      parent: [{ text: 'the archived session must not run' }],
      child: [{ text: CHILD_FINAL }],
      takeOver: { from: a, daemon: await freshDaemon() },
    })
    await b.wake()

    const released = await flushUntil({
      check: async () => {
        const { lease } = await b.plane.currentLease({ sessionId: SESSION })
        return lease.holderHostId === null && !lease.wantsHolder
      },
      attempts: 200,
      clock: b.clock,
      advanceMs: 500,
    })
    expect(released).toBe(true)
    await settleFor(b)

    expect(await childAnswers({ rig: b, childId })).toBe(1)
    expect(await archiveStopsLeft(b)).toBe(0)
  }, 30_000)
})
