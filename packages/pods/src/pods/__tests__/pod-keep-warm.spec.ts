import { describe, expect, it } from 'bun:test'
import {
  KEEP_WARM_AFTER_MS,
  keepWarmFenceHolds,
  keepWarmHeldOf,
  planKeepWarm,
  type KeepWarmFenceNow,
  type KeepWarmInstance,
  type KeepWarmLease,
  type KeepWarmSession,
} from '../pod-keep-warm'

const NOW = 100 * KEEP_WARM_AFTER_MS

const instanceOf = (overrides: Partial<KeepWarmInstance> = {}): KeepWarmInstance => ({
  id: 'inst-a',
  status: 'sleeping',
  sleptAtMs: NOW - KEEP_WARM_AFTER_MS,
  podSessionId: 'pod-a',
  ...overrides,
})

const leaseOf = (overrides: Partial<KeepWarmLease> = {}): KeepWarmLease => ({
  epoch: 3,
  holderHostId: null,
  wantsHolder: false,
  holdUntilMs: null,
  retryAfterMs: null,
  ...overrides,
})

const sessionOf = (overrides: Partial<KeepWarmSession> = {}): KeepWarmSession => ({
  sessionId: 'pod-a',
  podSessionId: 'pod-a',
  sandboxInstanceId: 'inst-a',
  live: true,
  nextInboxId: 9,
  lease: leaseOf(),
  ...overrides,
})

const plannedIds = (args: {
  instances: KeepWarmInstance[]
  sessions: KeepWarmSession[]
  limit?: number
}) => planKeepWarm({ ...args, nowMs: NOW }).map((target) => target.instanceId)

describe('keepWarmHeldOf', () => {
  it('is false without a lease row', () => {
    expect(keepWarmHeldOf({ lease: null, nowMs: NOW })).toBe(false)
  })

  it('is false for an idle lease', () => {
    expect(keepWarmHeldOf({ lease: leaseOf(), nowMs: NOW })).toBe(false)
  })

  it('is true while a host holds the lease', () => {
    expect(keepWarmHeldOf({ lease: leaseOf({ holderHostId: 7 }), nowMs: NOW })).toBe(true)
  })

  it('is true while the lease wants a holder', () => {
    expect(keepWarmHeldOf({ lease: leaseOf({ wantsHolder: true }), nowMs: NOW })).toBe(true)
  })

  it('is true while a start hold lasts', () => {
    expect(keepWarmHeldOf({ lease: leaseOf({ holdUntilMs: NOW + 1 }), nowMs: NOW })).toBe(true)
  })

  it('is false once the start hold passed', () => {
    expect(keepWarmHeldOf({ lease: leaseOf({ holdUntilMs: NOW }), nowMs: NOW })).toBe(false)
  })

  it('is true while a claim retry is due later', () => {
    expect(keepWarmHeldOf({ lease: leaseOf({ retryAfterMs: NOW + 1 }), nowMs: NOW })).toBe(true)
  })

  it('is false for a retry time left in the past', () => {
    expect(keepWarmHeldOf({ lease: leaseOf({ retryAfterMs: NOW - 1 }), nowMs: NOW })).toBe(false)
  })
})

describe('keepWarmFenceHolds', () => {
  const planned = new Map([
    ['pod-a', { epoch: 3, nextInboxId: 9 }],
    ['child', { epoch: null, nextInboxId: 2 }],
  ])
  const currentOf = (overrides: Record<string, KeepWarmFenceNow | undefined> = {}) => {
    const entries: [string, KeepWarmFenceNow | undefined][] = Object.entries({
      'pod-a': { nextInboxId: 9, lease: leaseOf() },
      child: { nextInboxId: 2, lease: null },
      ...overrides,
    })
    return new Map(
      entries.flatMap(([id, entry]) => (entry === undefined ? [] : [[id, entry] as const])),
    )
  }
  const holds = (current: ReadonlyMap<string, KeepWarmFenceNow>) =>
    keepWarmFenceHolds({ planned, current, nowMs: NOW })

  it('holds when nothing moved', () => {
    expect(holds(currentOf())).toBe(true)
  })

  it('breaks when a message was posted to a session', () => {
    expect(holds(currentOf({ child: { nextInboxId: 3, lease: null } }))).toBe(false)
  })

  it('breaks when a session disappeared', () => {
    expect(holds(currentOf({ child: undefined }))).toBe(false)
  })

  it('breaks when a lease epoch moved', () => {
    expect(holds(currentOf({ 'pod-a': { nextInboxId: 9, lease: leaseOf({ epoch: 4 }) } }))).toBe(
      false,
    )
  })

  it('breaks when a lease row appeared', () => {
    expect(holds(currentOf({ child: { nextInboxId: 2, lease: leaseOf({ epoch: 0 }) } }))).toBe(
      false,
    )
  })

  it('breaks when a lease is held at the same epoch', () => {
    const held = { nextInboxId: 9, lease: leaseOf({ retryAfterMs: NOW + 1000 }) }
    expect(holds(currentOf({ 'pod-a': held }))).toBe(false)
  })
})

describe('planKeepWarm', () => {
  it('warms a live pod asleep for the threshold, with its fence', () => {
    const targets = planKeepWarm({
      instances: [instanceOf()],
      sessions: [
        sessionOf(),
        sessionOf({ sessionId: 'child', sandboxInstanceId: null, nextInboxId: 2, lease: null }),
      ],
      nowMs: NOW,
    })
    expect(targets).toEqual([
      {
        instanceId: 'inst-a',
        podSessionId: 'pod-a',
        sleptForMs: KEEP_WARM_AFTER_MS,
        fence: new Map([
          ['pod-a', { epoch: 3, nextInboxId: 9 }],
          ['child', { epoch: null, nextInboxId: 2 }],
        ]),
      },
    ])
  })

  it('warms only sleeping instances', () => {
    for (const status of ['stopped', 'running', 'waking', 'stopping']) {
      expect(plannedIds({ instances: [instanceOf({ status })], sessions: [sessionOf()] })).toEqual(
        [],
      )
    }
  })

  it('skips an instance asleep for less than the threshold', () => {
    const instances = [instanceOf({ sleptAtMs: NOW - KEEP_WARM_AFTER_MS + 1 })]
    expect(plannedIds({ instances, sessions: [sessionOf()] })).toEqual([])
  })

  it('skips an instance with no sleep time', () => {
    expect(
      plannedIds({ instances: [instanceOf({ sleptAtMs: null })], sessions: [sessionOf()] }),
    ).toEqual([])
  })

  it('skips an instance with no pod session id', () => {
    const instances = [instanceOf({ podSessionId: undefined })]
    expect(plannedIds({ instances, sessions: [sessionOf()] })).toEqual([])
  })

  it('skips a pod with no live session', () => {
    expect(
      plannedIds({ instances: [instanceOf()], sessions: [sessionOf({ live: false })] }),
    ).toEqual([])
    expect(plannedIds({ instances: [instanceOf()], sessions: [] })).toEqual([])
  })

  it('skips a stray instance no session of the pod records', () => {
    const sessions = [sessionOf({ sandboxInstanceId: 'inst-new' })]
    expect(plannedIds({ instances: [instanceOf()], sessions })).toEqual([])
  })

  it('skips a pod when any of its sessions is held', () => {
    const sessions = [
      sessionOf(),
      sessionOf({
        sessionId: 'child',
        sandboxInstanceId: null,
        lease: leaseOf({ wantsHolder: true }),
      }),
    ]
    expect(plannedIds({ instances: [instanceOf()], sessions })).toEqual([])
  })

  it('orders the oldest sleep first and cuts to the limit', () => {
    const instances = [
      instanceOf({ id: 'young', podSessionId: 'pod-young', sleptAtMs: NOW - KEEP_WARM_AFTER_MS }),
      instanceOf({ id: 'old', podSessionId: 'pod-old', sleptAtMs: NOW - 3 * KEEP_WARM_AFTER_MS }),
      instanceOf({ id: 'mid', podSessionId: 'pod-mid', sleptAtMs: NOW - 2 * KEEP_WARM_AFTER_MS }),
    ]
    const sessions = instances.map((instance) =>
      sessionOf({
        sessionId: `${instance.podSessionId}`,
        podSessionId: `${instance.podSessionId}`,
        sandboxInstanceId: instance.id,
      }),
    )
    expect(plannedIds({ instances, sessions })).toEqual(['old', 'mid', 'young'])
    expect(plannedIds({ instances, sessions, limit: 2 })).toEqual(['old', 'mid'])
  })
})
