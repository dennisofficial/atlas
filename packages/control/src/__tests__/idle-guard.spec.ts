import { describe, expect, it } from 'bun:test'
import type { InboxEntry } from '@dltech/atlas-core'

import { idleReleaseGuardOf } from '../idle-guard'

const entry = (inboxId: number): InboxEntry => ({
  sessionId: 's-1',
  inboxId,
  kind: 'message',
  payload: '{}',
  postedAt: '2026-11-30T00:00:00.000Z',
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

describe('idleReleaseGuardOf', () => {
  it('lists the input a failed wake holds, so the release can settle it', () => {
    const guard = idleReleaseGuardOf({
      entries: [entry(3), entry(4)],
      failure: { inboxHead: 4 },
      wantsHolder: false,
    })
    expect(guard.heldIds).toEqual([3, 4])
    expect(guard.reasons).toEqual([])
    expect(guard.inboxHead).toBe(4)
  })

  it('keeps newer input claimable and out of the held list', () => {
    const guard = idleReleaseGuardOf({
      entries: [entry(3), entry(5)],
      failure: { inboxHead: 4 },
      wantsHolder: false,
    })
    expect(guard.heldIds).toEqual([3])
    expect(guard.reasons).toEqual(['input 5 is claimable'])
  })

  it('holds nothing without a failure', () => {
    const guard = idleReleaseGuardOf({
      entries: [entry(3)],
      failure: undefined,
      wantsHolder: false,
    })
    expect(guard.heldIds).toEqual([])
  })
})
