import { describe, expect, it } from 'bun:test'

import { EMPTY_PENDING, EPodPowerPhase, EPublisher, ESessionStatus } from '@dltech/atlas-core'

import type { LiveView } from '../src/live-view'
import type { ControlSessionRow } from '../src/session-rows'
import { statusOutputOf } from '../src/session-status-output'

const AT = '2026-11-26T10:00:00.000Z'

const rowOf = (overrides: Partial<ControlSessionRow> = {}): ControlSessionRow => ({
  sessionId: 'session-1',
  userId: 'user-1',
  projectId: null,
  title: null,
  mainThreadId: 'thread-1',
  createdAt: '2026-11-21T10:00:00.000Z',
  archivedAt: null,
  deletedAt: null,
  modelRef: 'anthropic/claude-haiku-4-5',
  modelEffort: 'medium',
  modelFast: false,
  credentialSource: 'platform',
  sandboxInstanceId: null,
  sandboxStatus: null,
  sandboxStatusAt: null,
  sandboxStatusReason: null,
  spawnedBySessionId: null,
  nested: true,
  podSessionId: null,
  podDesiredVcpus: null,
  podDesiredMemoryGb: null,
  podDesiredDiskGb: null,
  podSizeGeneration: 0,
  podActualVcpus: null,
  podActualMemoryGb: null,
  podAppliedGeneration: null,
  podResizeError: null,
  podWaitingSince: null,
  podParkedAt: null,
  podParkError: null,
  routineId: null,
  publisher: EPublisher.Operator,
  ...overrides,
})

const liveOf = (over: { live?: boolean; wantsHolder?: boolean } = {}): LiveView => ({
  value: {
    status: { state: ESessionStatus.Idle },
    context: null,
    spend: [],
    checkouts: { repos: [], primary: null },
    pluginViews: {},
  },
  lease: {
    sessionId: 'session-1',
    epoch: 0,
    holderHostId: null,
    wantsHolder: over.wantsHolder === true,
    attempts: 0,
    retryAfter: null,
  },
  live: over.live === true,
  setupRunning: false,
})

const podOf = (args: { session: ControlSessionRow | undefined; live?: LiveView }) =>
  statusOutputOf({
    live: args.live ?? liveOf(),
    pending: EMPTY_PENDING,
    inbox: [],
    running: [],
    session: args.session,
    openLink: false,
  }).pod

describe('the pod power phase in the session view', () => {
  it('reports no pod before a session exists', () => {
    expect(podOf({ session: undefined })).toBeUndefined()
  })

  it('reports the phase Agent37 reported, with its time', () => {
    const row = rowOf({ sandboxStatus: 'sleeping', sandboxStatusAt: AT })

    expect(podOf({ session: row })?.power).toEqual({ phase: EPodPowerPhase.Asleep, since: AT })
  })

  it('reports nothing when Agent37 has reported no status', () => {
    expect(podOf({ session: rowOf(), live: liveOf({ live: true }) })?.power).toEqual({
      phase: EPodPowerPhase.Unknown,
    })
  })

  it('reports a parked pod by the status, not by the park flag or a wanted holder', () => {
    const parked = rowOf({ podParkedAt: AT, sandboxStatus: 'running', sandboxStatusAt: AT })

    expect(podOf({ session: parked, live: liveOf({ live: true }) })?.power).toEqual({
      phase: EPodPowerPhase.Running,
      since: AT,
    })
    const asleep = rowOf({ sandboxStatus: 'sleeping', sandboxStatusAt: AT })

    expect(podOf({ session: asleep, live: liveOf({ wantsHolder: true }) })?.power).toEqual({
      phase: EPodPowerPhase.Asleep,
      since: AT,
    })
  })

  it('starts a waking pod, keeping the reason Agent37 stored', () => {
    const row = rowOf({
      sandboxStatus: 'waking',
      sandboxStatusAt: AT,
      sandboxStatusReason: 'The operation timed out before the instance was ready.',
    })
    const output = statusOutputOf({
      live: liveOf({ live: true }),
      pending: EMPTY_PENDING,
      inbox: [],
      running: [],
      session: row,
      openLink: false,
    })

    expect(output.pod?.power).toEqual({ phase: EPodPowerPhase.Starting, since: AT })
    expect(output.sandbox?.reason).toBe('The operation timed out before the instance was ready.')
  })

  it('fails a pod Agent37 put back to sleep with a reason', () => {
    const row = rowOf({
      sandboxStatus: 'sleeping',
      sandboxStatusAt: AT,
      sandboxStatusReason: 'The operation timed out before the instance was ready.',
    })

    expect(podOf({ session: row })?.power).toEqual({ phase: EPodPowerPhase.Failed, since: AT })
  })

  it('starts a pod Agent37 reports the stages of, whatever reason it carries', () => {
    const rows = [
      rowOf({ sandboxStatus: 'starting', sandboxStatusAt: AT, sandboxStatusReason: 'no capacity' }),
      rowOf({ sandboxStatus: 'starting', sandboxStatusAt: AT }),
    ]

    expect(rows.map((row) => podOf({ session: row })?.power?.phase)).toEqual([
      EPodPowerPhase.Starting,
      EPodPowerPhase.Starting,
    ])
  })

  it('fails a sandbox Agent37 reports failed', () => {
    const row = rowOf({
      sandboxStatus: 'failed',
      sandboxStatusAt: AT,
      sandboxStatusReason: 'The instance could not start.',
    })

    expect(podOf({ session: row })?.power).toEqual({ phase: EPodPowerPhase.Failed, since: AT })
  })

  it('carries a park failure without changing the phase', () => {
    const row = rowOf({
      podParkError: 'sleep failed',
      sandboxStatus: 'running',
      sandboxStatusAt: AT,
    })

    expect(podOf({ session: row })?.power).toEqual({
      phase: EPodPowerPhase.Running,
      since: AT,
      error: 'sleep failed',
    })
  })

  it('keeps the resize phase beside the power phase', () => {
    const row = rowOf({
      podResizeError: 'resize failed',
      sandboxStatus: 'running',
      sandboxStatusAt: AT,
    })

    expect(podOf({ session: row })?.phase).toBe('failed')
    expect(podOf({ session: row })?.power).toEqual({ phase: EPodPowerPhase.Running, since: AT })
  })
})
