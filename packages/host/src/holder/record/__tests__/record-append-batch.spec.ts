import { describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { toCallId, toRunId, toThreadId } from '@dltech/atlas-core'

import { RemoteCalls } from '../../../calls/remote-calls'
import { SessionRecord } from '../record-adapter'

const SESSION = 'session-1'
const THREAD = toThreadId('thread-1')
const AT = '2026-11-08T12:00:00.000Z'

const timers = {
  now: () => Date.parse(AT),
  setTimeout: () => 0,
  clearTimeout: () => {},
  random: () => 0.5,
}

type CountedPlane = {
  plane: ControlPlane
  epoch: number
  calls: { events: readonly unknown[] }[]
}

const countedPlane = async (): Promise<CountedPlane> => {
  const plane = new ControlPlane({ store: new InMemoryControlStore({ clock: () => AT }) })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  const calls: { events: readonly unknown[] }[] = []
  const append = plane.append.bind(plane)
  plane.append = async (params) => {
    calls.push({ events: params.events })
    return append(params)
  }
  return { plane, epoch, calls }
}

const remoteCallsOf = (acked?: string[]): RemoteCalls => {
  const remoteCalls = new RemoteCalls({
    sessionId: SESSION,
    token: 'token',
    connector: async () => {
      throw new Error('the probe append never reaches the sandbox')
    },
    timers,
    onFenced: () => {},
  })
  if (acked !== undefined) {
    remoteCalls.ackScope = async (args) => {
      acked.push(args.scopeKey)
    }
  }
  return remoteCalls
}

const openRecord = async (args: {
  plane: ControlPlane
  epoch: number
  daemonTools?: ReadonlySet<string>
  acked?: string[]
}): Promise<SessionRecord> =>
  SessionRecord.open({
    plane: args.plane,
    threadId: THREAD,
    epoch: args.epoch,
    timers,
    remoteCalls: remoteCallsOf(args.acked),
    daemonTools: args.daemonTools ?? new Set<string>(),
    nowIso: () => AT,
  })

describe('SessionRecord one commit per append', () => {
  it('commits three drafts in a single plane.append with contiguous seqs', async () => {
    const { plane, epoch, calls } = await countedPlane()
    const record = await openRecord({ plane, epoch })

    await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [
        { type: 'assistant-said', parts: [{ type: 'text', text: 'working on it' }] },
        { type: 'tool-dispatched', callId: toCallId('call-1'), name: 'read' },
        { type: 'tool-result', callId: toCallId('call-1'), name: 'read', output: { ok: true } },
      ],
    })

    expect(calls.length).toBe(1)
    expect(calls[0]?.events.length).toBe(3)
    const events = record.eventCache().windowEvents()
    expect(events.map((event) => event.type)).toEqual([
      'assistant-said',
      'tool-dispatched',
      'tool-result',
    ])
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3])
  })

  it('commits an input-posted and the user-said that consumes it in the same call', async () => {
    const { plane, epoch, calls } = await countedPlane()
    const record = await openRecord({ plane, epoch })

    await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [
        { type: 'input-posted', inboxId: 3, kind: 'message', postedAt: AT, text: 'hello' },
        { type: 'user-said', text: 'hello', inboxId: 3 },
      ],
    })

    expect(calls.length).toBe(1)
    expect(calls[0]?.events.length).toBe(2)
    expect(
      record
        .eventCache()
        .windowEvents()
        .map((event) => event.type),
    ).toEqual(['input-posted', 'user-said'])
  })

  it('makes no plane.append call when every draft is dropped', async () => {
    const { plane, epoch, calls } = await countedPlane()
    const record = await openRecord({ plane, epoch })

    const events = await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [],
    })

    expect(events).toEqual([])
    expect(calls.length).toBe(0)
  })
})

describe('SessionRecord start markers that queue up together', () => {
  const marker = (args: { record: SessionRecord; callId: string; runId?: string }) =>
    args.record.append({
      threadId: THREAD,
      runId: toRunId(args.runId ?? 'run-1'),
      drafts: [{ type: 'tool-dispatched', callId: toCallId(args.callId), name: 'probe' }],
    })

  it('share one commit, keep their own run and get only their own event back', async () => {
    const { plane, epoch, calls } = await countedPlane()
    const record = await openRecord({ plane, epoch })

    const [first, second] = await Promise.all([
      marker({ record, callId: 'call-1', runId: 'run-1' }),
      marker({ record, callId: 'call-2', runId: 'run-2' }),
    ])

    expect(calls.map((call) => call.events.length)).toEqual([2])
    expect(first).toMatchObject([{ callId: 'call-1', runId: 'run-1', seq: 1 }])
    expect(second).toMatchObject([{ callId: 'call-2', runId: 'run-2', seq: 2 }])
  })

  it('stay behind a write that was queued between them', async () => {
    const { plane, epoch } = await countedPlane()
    const record = await openRecord({ plane, epoch })

    await Promise.all([
      marker({ record, callId: 'call-1' }),
      record.append({
        threadId: THREAD,
        runId: toRunId('run-1'),
        drafts: [{ type: 'assistant-said', parts: [{ type: 'text', text: 'between' }] }],
      }),
      marker({ record, callId: 'call-2' }),
    ])

    expect(
      record
        .eventCache()
        .windowEvents()
        .map((event) => event.type),
    ).toEqual(['tool-dispatched', 'assistant-said', 'tool-dispatched'])
  })

  it('commit without a neighbour that cannot be written, which alone fails', async () => {
    const { plane, epoch, calls } = await countedPlane()
    const record = await openRecord({ plane, epoch })

    const settled = await Promise.allSettled([
      marker({ record, callId: 'call-1' }),
      record.append({
        threadId: THREAD,
        runId: toRunId('run-1'),
        drafts: [{ type: 'fact-recorded', key: 'k', kind: 'k', value: 1n }],
      }),
      marker({ record, callId: 'call-2' }),
    ])

    expect(settled.map((outcome) => outcome.status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
    expect(calls.map((call) => call.events.length)).toEqual([2])
  })
})

describe('SessionRecord daemon acks', () => {
  it('commits the next append while the daemon still holds the previous result', async () => {
    const { plane, epoch } = await countedPlane()
    const remoteCalls = remoteCallsOf()
    const started = Promise.withResolvers<void>()
    const reply = Promise.withResolvers<void>()
    let headAtAck: number | undefined
    remoteCalls.ackScope = async () => {
      headAtAck = (await plane.head({ threadId: THREAD })).seq
      started.resolve()
      await reply.promise
    }
    const record = await SessionRecord.open({
      plane,
      threadId: THREAD,
      epoch,
      timers,
      remoteCalls,
      daemonTools: new Set(['read']),
      nowIso: () => AT,
    })
    const runId = toRunId('run-1')
    const first = record.append({
      threadId: THREAD,
      runId,
      drafts: [
        { type: 'tool-result', callId: toCallId('call-1'), name: 'read', output: { ok: true } },
      ],
    })
    await started.promise
    const next = record.append({
      threadId: THREAD,
      runId,
      drafts: [{ type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] }],
    })
    try {
      const committed = await Promise.race([
        next.then(() => true),
        new Promise<boolean>((resolve) => setImmediate(() => resolve(false))),
      ])
      expect(headAtAck).toBe(1)
      expect(committed).toBe(true)
      expect((await plane.head({ threadId: THREAD })).seq).toBe(2)
    } finally {
      reply.resolve()
      await Promise.all([first, next])
    }
  })

  it('acks every daemon tool-result scope after the single commit', async () => {
    const { plane, epoch, calls } = await countedPlane()
    const acked: string[] = []
    const record = await openRecord({
      plane,
      epoch,
      daemonTools: new Set(['bash', 'read']),
      acked,
    })

    await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [
        { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output: { ok: true } },
        { type: 'tool-result', callId: toCallId('call-2'), name: 'read', output: { ok: true } },
        { type: 'tool-result', callId: toCallId('call-3'), name: 'write', output: { ok: true } },
      ],
    })

    expect(calls.length).toBe(1)
    expect(acked).toEqual(['call-1', 'call-2'])
  })
})
