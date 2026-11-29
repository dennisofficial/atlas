import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'

import { workHintOf } from '../session-state'

const LEASE = { epoch: 1, holderHostId: 1, live: true }

describe('workHintOf', () => {
  it('names the sandbox wait while a tool waits for the sandbox', () => {
    expect(workHintOf({ state: ESessionStatus.WaitingForSandbox, lease: LEASE })).toBe(
      'Waiting for the sandbox to start',
    )
  })

  it('has no hint for any other status', () => {
    expect(workHintOf({ state: ESessionStatus.RunningTool, lease: LEASE })).toBeUndefined()
    expect(workHintOf({ state: ESessionStatus.Thinking, lease: LEASE })).toBeUndefined()
    expect(workHintOf(undefined)).toBeUndefined()
  })
})
