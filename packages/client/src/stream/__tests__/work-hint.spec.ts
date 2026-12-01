import { describe, expect, it } from 'bun:test'

import { ESessionStatus, SANDBOX_WAKE_REASON } from '@dltech/atlas-core'

import { ESessionConnection } from '../session-follower'
import { isWakingSandbox, sessionStateLineOf, workHintOf } from '../session-state'

const LEASE = { epoch: 1, holderHostId: 1, live: true }

const SINCE = '2026-11-30T10:00:00.000Z'
const atSeconds = (seconds: number): number => Date.parse(SINCE) + seconds * 1000

describe('workHintOf', () => {
  it('names the sandbox wait while a tool waits for the sandbox', () => {
    expect(workHintOf({ status: { state: ESessionStatus.WaitingForSandbox, lease: LEASE } })).toBe(
      'Waiting for the sandbox to start',
    )
  })

  it('names the wake while the host waits on a sandbox wake', () => {
    const status = {
      state: ESessionStatus.WaitingForSandbox,
      reason: SANDBOX_WAKE_REASON,
      lease: LEASE,
    }
    expect(workHintOf({ status })).toBe('Waking the sandbox')
    expect(
      sessionStateLineOf({ status, connection: ESessionConnection.Live, error: undefined }),
    ).toBe('Waking the sandbox')
  })

  it('counts the wait from the instant the status carries', () => {
    const status = {
      state: ESessionStatus.WaitingForSandbox,
      reason: SANDBOX_WAKE_REASON,
      since: SINCE,
      lease: LEASE,
    }
    expect(workHintOf({ status, now: atSeconds(12) })).toBe('Waking the sandbox 12 s')
    expect(workHintOf({ status, now: atSeconds(125) })).toBe('Waking the sandbox 2 min 5 s')
    expect(workHintOf({ status, now: atSeconds(0) })).toBe('Waking the sandbox')
  })

  it('counts a first start from the step that began it', () => {
    const status = { state: ESessionStatus.WaitingForSandbox, since: SINCE, lease: LEASE }
    expect(workHintOf({ status, now: atSeconds(12) })).toBe('Waiting for the sandbox to start 12 s')
  })

  it('has no hint for any other status', () => {
    expect(
      workHintOf({ status: { state: ESessionStatus.RunningTool, lease: LEASE } }),
    ).toBeUndefined()
    expect(workHintOf({ status: { state: ESessionStatus.Thinking, lease: LEASE } })).toBeUndefined()
    expect(workHintOf({ status: undefined })).toBeUndefined()
  })
})

describe('isWakingSandbox', () => {
  it('is true only for the sandbox wake wait', () => {
    expect(
      isWakingSandbox({
        state: ESessionStatus.WaitingForSandbox,
        reason: SANDBOX_WAKE_REASON,
        lease: LEASE,
      }),
    ).toBe(true)
  })

  it('is false for a tool waiting on the sandbox and for any other status', () => {
    expect(isWakingSandbox({ state: ESessionStatus.WaitingForSandbox, lease: LEASE })).toBe(false)
    expect(isWakingSandbox({ state: ESessionStatus.Thinking, lease: LEASE })).toBe(false)
    expect(isWakingSandbox(undefined)).toBe(false)
  })
})
