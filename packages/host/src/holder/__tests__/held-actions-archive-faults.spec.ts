import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  EAgentStatus,
  ETurnCause,
  ETurnOutcome,
  INBOX_KIND_EVENT,
  inboxEventPayloadOf,
  startHoldUntil,
  toCallId,
  toRunId,
  toThreadId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ControlPlane, type AppendHook } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'

import {
  flushUntil,
  FakeClock,
  makeRig,
  seedSession,
  SESSION,
  THREAD,
  THREAD_ID,
} from './holder-rig'

type Rig = Awaited<ReturnType<typeof makeRig>>

const eventsOf = async (rig: Rig): Promise<RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 500, visible: false }))
    .events

const leaseOf = async (rig: Rig) => (await rig.plane.currentLease({ sessionId: SESSION })).lease

const seedBodies = async (args: {
  rig: Rig
  bodies: readonly RecordEventBody[]
}): Promise<void> => {
  const { epoch } = await args.rig.plane.grant({ sessionId: SESSION, hostId: 9 })
  const head = await args.rig.plane.head({ threadId: THREAD_ID })
  await args.rig.plane.append({
    threadId: THREAD_ID,
    epoch,
    events: chainEvents({
      threadId: toThreadId(THREAD),
      runId: toRunId('seed-bodies'),
      epoch,
      at: new Date(args.rig.clock.now()).toISOString(),
      bodies: [{ type: 'workspace-prepared' }, ...args.bodies],
      from: head,
    }),
  })
}

const archive = async (rig: Rig): Promise<void> => {
  await rig.plane.setSessionArchived({
    sessionId: SESSION,
    archivedAt: new Date(rig.clock.now()).toISOString(),
  })
}

const waitForRelease = async (rig: Rig): Promise<void> => {
  const released = await flushUntil({
    check: async () => (await leaseOf(rig)).holderHostId === null,
    attempts: 200,
    clock: rig.clock,
    advanceMs: 1_000,
  })
  expect(released).toBe(true)
}

const archivedOnFailingTurnClose = async (args: {
  bodies: readonly RecordEventBody[]
  failing: { on: boolean }
}): Promise<Rig> => {
  const clock = new FakeClock()
  const store = new InMemoryControlStore({ clock: () => new Date(clock.now()).toISOString() })
  const hook: AppendHook = {
    name: 'fail-turn-ended',
    appliesTo: (event) => event.type === 'turn-ended',
    handle: async () => {
      if (!args.failing.on) return
      throw new Error('the appender died while closing the turn')
    },
  }
  const plane = new ControlPlane({
    store,
    clock: () => new Date(clock.now()).toISOString(),
    appendHooks: [hook],
  })
  const rig = await makeRig({ plane, store, clock, appendRetryMs: 50 })
  await seedSession(rig)
  await seedBodies({ rig, bodies: args.bodies })
  await rig.plane.revoke({
    sessionId: SESSION,
    wantsHolder: true,
    holdUntil: startHoldUntil({ now: Date.now() }),
  })
  await archive(rig)
  await rig.holder.start()
  await rig.wake()
  return rig
}

describe('an archive release that fails part way', () => {
  it('keeps the archive stop unconsumed when closing the turn fails, and a second holder ends it once', async () => {
    const failing = { on: true }
    const rig = await archivedOnFailingTurnClose({
      failing,
      bodies: [
        { type: 'turn-started', turnId: 'turn-open', cause: ETurnCause.Input },
        { type: 'tool-dispatched', callId: toCallId('c1'), name: 'bash' },
      ],
    })
    const held = await flushUntil({
      check: async () => rig.holder.heldIds().length === 1,
      attempts: 200,
      clock: rig.clock,
      advanceMs: 10,
    })
    expect(held).toBe(true)
    const lost = await flushUntil({
      check: async () => rig.holder.heldIds().length === 0,
      attempts: 200,
      clock: rig.clock,
      advanceMs: 1_000,
    })
    expect(lost).toBe(true)
    await rig.flush()

    expect((await eventsOf(rig)).filter((event) => event.type === 'turn-ended')).toEqual([])
    const remaining = await rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 10 })
    expect(remaining.map((entry) => entry.consumedSeq)).toEqual([null])

    failing.on = false
    const next = await makeRig({
      plane: rig.plane,
      store: rig.store,
      bus: rig.bus,
      clock: rig.clock,
      daemon: rig.daemon,
      appendRetryMs: 50,
    })
    await next.holder.start()
    await next.wake()
    await waitForRelease(next)
    await next.flush()

    const endings = (await eventsOf(rig)).filter((event) => event.type === 'turn-ended')
    expect(endings).toHaveLength(1)
    expect(endings[0]).toMatchObject({ outcome: ETurnOutcome.Stopped })
    expect(await rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 10 })).toEqual([])
  }, 20_000)

  it('stays released when queued work follows a release that throws, keeping one stopped turn', async () => {
    const rig = await makeRig({
      script: [
        { calls: [{ callId: 'call-1', name: 'bash', input: { command: 'sleep 600' } }] },
        { text: 'never reached' },
      ],
    })
    await seedSession(rig)
    await rig.plane.revoke({
      sessionId: SESSION,
      wantsHolder: true,
      holdUntil: startHoldUntil({ now: Date.now() }),
    })
    await rig.holder.start()
    await rig.post('work')
    await rig.wake()

    const dispatched = await flushUntil({
      check: async () => (await eventsOf(rig)).some((event) => event.type === 'tool-dispatched'),
      attempts: 200,
      clock: rig.clock,
      advanceMs: 100,
    })
    expect(dispatched).toBe(true)

    const runtime = rig.runtimes[0]
    if (runtime === undefined) throw new Error('no runtime')
    const original = runtime.release
    let failed = 0
    runtime.release = async () => {
      if (failed !== 0) return original()
      failed += 1
      throw new Error('sandbox stop failed')
    }

    await rig.post('later')
    await rig.plane.post({
      sessionId: SESSION,
      kind: INBOX_KIND_EVENT,
      payload: inboxEventPayloadOf({
        event: {
          type: 'agent-ended',
          agentId: toThreadId('explore-1'),
          agentType: 'explore',
          intent: 'archive',
          status: EAgentStatus.Finished,
          prose: 'done',
          turns: 1,
          toolCalls: 1,
        },
        clientId: 'agent-ended:explore-1:1',
      }),
    })
    const runsBefore = rig.runCount()

    await archive(rig)
    await rig.wake()
    await waitForRelease(rig)
    await rig.flush()

    expect(failed).toBe(1)
    const lease = await leaseOf(rig)
    expect(lease.holderHostId).toBeNull()
    expect(lease.wantsHolder).toBe(false)
    expect(rig.runCount()).toBe(runsBefore)

    const events = await eventsOf(rig)
    expect(events.filter((event) => event.type === 'turn-started')).toHaveLength(1)
    const endings = events.filter((event) => event.type === 'turn-ended')
    expect(endings).toHaveLength(1)
    expect(endings[0]).toMatchObject({ outcome: ETurnOutcome.Stopped })
    const inbox = await rig.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 10 })
    expect(inbox.map((entry) => entry.kind).sort()).toEqual(['event', 'message'])
  }, 20_000)
})
