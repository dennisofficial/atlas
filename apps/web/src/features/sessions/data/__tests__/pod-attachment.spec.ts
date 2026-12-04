import { describe, expect, it } from 'bun:test'

import { podPowerOf } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { isPodParked, podAttached, podReady } from '../pod-attachment'

const statusOf = (sandboxStatus: string): SessionStatusOutput => ({
  state: 'idle' as SessionStatusOutput['state'],
  lease: { epoch: 1, holderHostId: null, live: false },
  pod: {
    phase: 'steady',
    power: podPowerOf({
      sandboxStatus,
      sandboxStatusAt: '2026-01-01T00:00:00.000Z',
      sandboxStatusReason: null,
      parkError: null,
    }),
  },
})

describe('pod attachment', () => {
  it('treats a missing holder on a running sandbox as attached', () => {
    expect(podAttached(statusOf('running'))).toBe(true)
    expect(isPodParked(statusOf('running'))).toBe(false)
  })

  it('treats a parked sandbox as parked', () => {
    expect(isPodParked(statusOf('sleeping'))).toBe(true)
    expect(podAttached(statusOf('stopped'))).toBe(false)
    expect(podAttached(statusOf('failed'))).toBe(false)
  })

  it('waits for a live holder before it calls the pod ready', () => {
    expect(podReady(undefined)).toBe(false)
    expect(podReady(statusOf('running'))).toBe(false)
    expect(
      podReady({
        ...statusOf('running'),
        lease: { epoch: 1, holderHostId: 7, live: true },
      }),
    ).toBe(true)
    expect(
      podReady({
        ...statusOf('running'),
        lease: { epoch: 1, holderHostId: 7, live: false },
      }),
    ).toBe(false)
    expect(
      podReady({
        ...statusOf('sleeping'),
        lease: { epoch: 1, holderHostId: 7, live: true },
      }),
    ).toBe(false)
  })

  it('treats an unrecorded sandbox as attached so a request can wake it', () => {
    expect(podAttached(undefined)).toBe(true)
    expect(
      podAttached({
        state: 'idle' as SessionStatusOutput['state'],
        lease: { epoch: 0, holderHostId: null, live: false },
        sandbox: null,
      }),
    ).toBe(true)
  })
})
