import { describe, expect, it } from 'bun:test'

import { EAgentStatus, EShellStatus, inboxEventOf, type EventBody } from '@dltech/atlas-core'

import { flushUntil, SESSION, THREAD_ID } from './holder-rig'
import {
  backgroundShellStep,
  CHILD_WAITING,
  eventsIn,
  ofType,
  said,
  spawnStep,
  until,
  waitRigOf,
  type ProbeState,
} from '../crew/__tests__/child-shell-wait-rig'

const PARENT_DONE = 'ARCHIVE-LIVE-CHILD parent done'

const childEndingOf = async (args: {
  rig: Awaited<ReturnType<typeof waitRigOf>>
  childId: string
}): Promise<Extract<EventBody, { type: 'agent-ended' }>[]> => {
  const inbox = await args.rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })
  return inbox.flatMap((entry) => {
    const read = inboxEventOf(entry.payload)
    return read.ok && read.event.type === 'agent-ended' && read.event.agentId === args.childId
      ? [read.event]
      : []
  })
}

describe('a live holder archiving a session whose sub-agent holds a shell', () => {
  it('kills the shell and ends the sub-agent stopped before releasing', async () => {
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
        ofType(await eventsIn({ rig, threadId: state.agentId }), 'background-shell-started')
          .length === 1 &&
        said(await eventsIn({ rig, threadId: THREAD_ID }), PARENT_DONE),
    })
    expect(started).toBe(true)
    if (state.agentId === undefined) throw new Error('the parent never spawned the child')
    const childId = state.agentId as string

    await rig.plane.setSessionArchived({
      sessionId: SESSION,
      archivedAt: new Date(rig.clock.now()).toISOString(),
    })
    await rig.wake()

    const released = await flushUntil({
      check: async () =>
        (await rig.plane.currentLease({ sessionId: SESSION })).lease.holderHostId === null,
      attempts: 200,
      clock: rig.clock,
      advanceMs: 500,
    })
    expect(released).toBe(true)

    const ending = await childEndingOf({ rig, childId })
    expect(ending).toMatchObject([{ status: EAgentStatus.Stopped }])
    const childEvents = await eventsIn({ rig, threadId: childId })
    expect(ofType(childEvents, 'background-shell-ended')).toMatchObject([
      { status: EShellStatus.Killed },
    ])
    expect(ofType(childEvents, 'assistant-said')).toHaveLength(1)
  }, 30_000)
})
