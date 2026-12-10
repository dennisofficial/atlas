import { describe, expect, it } from 'bun:test'

import { EAgentStatus, EShellStatus, inboxEventOf, type ThreadId } from '@dltech/atlas-core'

import { SESSION } from './holder-rig'
import {
  backgroundShellStep,
  CHILD_WAITING,
  drainPastCap,
  eventsIn,
  ofType,
  spawnStep,
  until,
  waitRigOf,
  type ProbeState,
} from '../crew/__tests__/child-shell-wait-rig'

describe('a takeover of an archived session whose sub-agent holds a shell', () => {
  it('settles the sub-agent before the archive stop is consumed', async () => {
    const state: ProbeState = { crew: undefined, agentId: undefined }
    const a = await waitRigOf({
      state,
      parent: [spawnStep, { text: 'parent done' }],
      child: [backgroundShellStep('bg'), { text: CHILD_WAITING }],
    })
    await a.post('spawn the worker')
    await a.wake()
    const started = await until({
      rig: a,
      check: async () =>
        state.agentId !== undefined &&
        ofType(await eventsIn({ rig: a, threadId: state.agentId }), 'background-shell-started')
          .length === 1,
    })
    expect(started).toBe(true)
    if (state.agentId === undefined) throw new Error('the parent never spawned the child')
    const childId = state.agentId as ThreadId

    await drainPastCap(a)
    await a.plane.setSessionArchived({
      sessionId: SESSION,
      archivedAt: new Date(a.clock.now()).toISOString(),
    })

    const b = await waitRigOf({
      state,
      parent: [{ text: 'the archived session must not run' }],
      child: [{ text: 'the sub-agent must not resume' }],
      takeOver: { from: a },
    })
    await b.wake()

    const ended = await until({
      rig: b,
      check: async () =>
        (await b.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })).some((entry) => {
          const read = inboxEventOf(entry.payload)
          return read.ok && read.event.type === 'agent-ended' && read.event.agentId === childId
        }),
    })
    expect(ended).toBe(true)

    const inbox = await b.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })
    const ending = inbox.flatMap((entry) => {
      const read = inboxEventOf(entry.payload)
      return read.ok && read.event.type === 'agent-ended' && read.event.agentId === childId
        ? [read.event]
        : []
    })
    expect(ending).toMatchObject([{ status: EAgentStatus.Stopped }])
    const childEvents = await eventsIn({ rig: b, threadId: childId })
    expect(ofType(childEvents, 'background-shell-ended')).toMatchObject([
      { status: EShellStatus.Killed },
    ])
    expect(ofType(childEvents, 'assistant-said')).toHaveLength(1)
  }, 30_000)
})
