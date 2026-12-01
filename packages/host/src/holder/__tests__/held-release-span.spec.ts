import { describe, expect, it } from 'bun:test'

import { EHeldOutcome, type InboxEntry, type ThreadId } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import type { BranchObserver } from '../branch-observer'
import { HeldEnding } from '../held-ending'
import type { HeldSessionDeps } from '../held-session-deps'
import type { HeldTurns } from '../held-turns'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'
import { FakeClock } from './rig-fakes'

const SESSION = 'session-release'
const THREAD = 'thread-release' as ThreadId

const entryOf = (inboxId: number): InboxEntry => ({
  sessionId: SESSION,
  inboxId,
  kind: 'prompt',
  payload: '{}',
  postedAt: '',
  consumedSeq: null,
  threadId: THREAD,
  senderSessionId: null,
})

type Rig = {
  ending: HeldEnding
  clock: FakeClock
  order: string[]
  trace: RecordingTracer
}

const rigOf = (args: {
  leaseEpoch?: number | undefined
  beforeRelease?: (clock: FakeClock, order: string[]) => Promise<void>
}): Rig => {
  const clock = new FakeClock()
  const order: string[] = []
  const trace = new RecordingTracer()
  const lease = { epoch: args.leaseEpoch ?? 4, wantsHolder: true }
  const deps = {
    sessionId: SESSION,
    plane: {
      currentLease: async () => {
        order.push('currentLease')
        clock.advance(1)
        return { lease, live: true }
      },
      revoke: async () => ({ ok: false }),
    },
    timers: clock,
    ids: { nextRunId: () => 'run-1' },
  } as unknown as HeldSessionDeps
  const runtime = {
    trace,
    release: async () => {
      order.push('release')
      clock.advance(7)
    },
    remoteCalls: {
      handoff: () => order.push('handoff'),
      close: () => order.push('close'),
    },
  } as unknown as SessionRuntime
  const record = {
    eventCache: () => ({ hostState: () => ({ turn: { open: [] } }) }),
    append: async () => {
      order.push('append')
      clock.advance(2)
      return []
    },
    checkpoint: () => ({
      request: () => order.push('checkpointRequest'),
      flush: async () => {
        order.push('checkpoint')
        clock.advance(3)
      },
    }),
    fence: () => order.push('record-fence'),
  } as unknown as SessionRecord
  const ending = new HeldEnding({
    sessionId: SESSION,
    deps,
    lifetimeAbort: new AbortController(),
    turns: {
      turnRunning: false,
      abort: () => order.push('abort'),
    } as unknown as HeldTurns,
    isDraining: () => false,
    childrenHandoff: () => order.push('children'),
    branches: () => ({ stop: () => order.push('branches-stop') }) as unknown as BranchObserver,
    record: () => record,
    runtime: () => runtime,
    reconciler: () => undefined,
    beforeRelease: async () => {
      if (args.beforeRelease !== undefined) return args.beforeRelease(clock, order)
      order.push('beforeRelease')
      clock.advance(5)
    },
  })
  return { ending, clock, order, trace }
}

const release = async (rig: Rig): Promise<void> => {
  rig.ending.begin(4)
  await rig.ending.releaseIdle({ entries: [entryOf(3)], failure: undefined, threadId: THREAD })
}

describe('an idle release', () => {
  it('records one holder.release span with a lap per phase and no phase counted twice', async () => {
    const rig = rigOf({})

    await release(rig)

    const [span] = rig.trace.named(ESpan.Release)
    expect(span?.ended).toBe(true)
    expect(span?.parent).toBeUndefined()
    expect(span?.fields.sessionId).toBe(SESSION)
    expect(span?.fields.extra).toEqual({ outcome: EHeldOutcome.Idle })
    expect(span?.fields.timings).toEqual({
      currentLease: 1,
      beforeRelease: 5,
      closeTurn: 0,
      markSettled: 2,
      checkpoint: 3,
      runtimeRelease: 7,
    })
    expect(rig.clock.now()).toBe(18)
    expect(rig.ending.released).toBe(true)
    expect(rig.order).toEqual([
      'currentLease',
      'beforeRelease',
      'append',
      'checkpointRequest',
      'checkpoint',
      'release',
    ])
  })

  it('closes the span with the laps it reached when a phase throws', async () => {
    const rig = rigOf({
      beforeRelease: async (clock, order) => {
        order.push('beforeRelease')
        clock.advance(4)
        throw new Error('rescan failed')
      },
    })

    await expect(release(rig)).rejects.toThrow('rescan failed')

    const [span] = rig.trace.named(ESpan.Release)
    expect(span?.ended).toBe(true)
    expect(span?.fields.timings).toEqual({ currentLease: 1, beforeRelease: 4 })
    expect(rig.ending.released).toBe(false)
    expect(rig.order).not.toContain('release')
  })

  it('keeps the lease fence: an epoch that moved fences the session and releases nothing', async () => {
    const rig = rigOf({ leaseEpoch: 5 })

    await release(rig)

    const [span] = rig.trace.named(ESpan.Release)
    expect(span?.ended).toBe(true)
    expect(span?.fields.timings).toEqual({ currentLease: 1 })
    expect(span?.fields.extra).toEqual({ outcome: EHeldOutcome.Fenced })
    expect(rig.order).toEqual([
      'currentLease',
      'branches-stop',
      'record-fence',
      'handoff',
      'abort',
      'children',
      'close',
    ])
  })
})
