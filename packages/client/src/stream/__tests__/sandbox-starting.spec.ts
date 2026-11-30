import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { isSandboxStartingOf } from '../sandbox-starting'
import { sessionStateLineOf } from '../session-state'
import { ESessionConnection } from '../session-follower'

describe('isSandboxStartingOf', () => {
  for (const status of [
    ESandboxStatus.Provisioning,
    ESandboxStatus.Starting,
    ESandboxStatus.Restarting,
    ESandboxStatus.Updating,
    ESandboxStatus.Waking,
  ])
    it(`counts ${status} as starting`, () => {
      expect(isSandboxStartingOf(status)).toBe(true)
    })

  for (const status of [ESandboxStatus.Running, ESandboxStatus.Sleeping, ESandboxStatus.Failed])
    it(`does not count ${status} as starting`, () => {
      expect(isSandboxStartingOf(status)).toBe(false)
    })

  it('does not count a missing sandbox as starting', () => {
    expect(isSandboxStartingOf(undefined)).toBe(false)
  })
})

describe('sessionStateLineOf for a tool call waiting on the sandbox', () => {
  it('names the wait', () => {
    const line = sessionStateLineOf({
      status: {
        state: ESessionStatus.WaitingForSandbox,
        lease: { epoch: 1, holderHostId: 1, live: true },
      },
      connection: ESessionConnection.Live,
      error: undefined,
    })
    expect(line).toBe('Waiting for the sandbox to start')
  })
})
