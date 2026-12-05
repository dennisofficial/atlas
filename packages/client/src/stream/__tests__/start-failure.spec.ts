import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'

import type { SessionSnapshot } from '../session-follower'
import { startFailureOf } from '../session-state'

const statusOf = (args: {
  state: ESessionStatus
  reason?: string
  since?: string
}): NonNullable<SessionSnapshot['status']> => ({
  state: args.state,
  lease: { epoch: 1, holderHostId: null, live: true },
  ...(args.reason === undefined ? {} : { reason: args.reason }),
  ...(args.since === undefined ? {} : { since: args.since }),
})

describe('startFailureOf', () => {
  it('reports the reason a session failed to start', () => {
    expect(
      startFailureOf(statusOf({ state: ESessionStatus.StartFailed, reason: 'no credentials' })),
    ).toEqual({ reason: 'no credentials', since: undefined })
  })

  it('reports when the failure was recorded, so a new failure is told apart', () => {
    const since = '2026-12-05T20:57:00.000Z'
    expect(startFailureOf(statusOf({ state: ESessionStatus.StartFailed, since }))?.since).toBe(
      since,
    )
  })

  it('reports a start failure that carries no reason', () => {
    expect(startFailureOf(statusOf({ state: ESessionStatus.StartFailed }))).toEqual({
      reason: undefined,
      since: undefined,
    })
  })

  it('says nothing for any other status', () => {
    expect(
      startFailureOf(statusOf({ state: ESessionStatus.Failed, reason: 'boom' })),
    ).toBeUndefined()
    expect(startFailureOf(statusOf({ state: ESessionStatus.SetupFailed }))).toBeUndefined()
    expect(startFailureOf(statusOf({ state: ESessionStatus.Idle }))).toBeUndefined()
  })

  it('says nothing while the status is unknown', () => {
    expect(startFailureOf(undefined)).toBeUndefined()
  })
})
