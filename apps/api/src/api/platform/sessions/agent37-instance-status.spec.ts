import { ESandboxStatus } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { instanceObservationOf, sandboxStatusOf } from './agent37-instance-status'

const INSTANCE = 'ins_status'

describe('sandboxStatusOf', () => {
  it('maps an agent37 status onto the sandbox status enum', () => {
    expect(sandboxStatusOf('running')).toBe(ESandboxStatus.Running)
    expect(sandboxStatusOf('sleeping')).toBe(ESandboxStatus.Sleeping)
    expect(sandboxStatusOf('exploded')).toBeUndefined()
  })
})

describe('instanceObservationOf', () => {
  it('carries the status and the status_reason message', () => {
    expect(
      instanceObservationOf({
        id: INSTANCE,
        status: 'waking',
        url: 'https://example.test',
        status_reason: { code: 'timeout', message: 'boot timed out' },
      }),
    ).toEqual({ status: ESandboxStatus.Waking, reason: 'boot timed out' })
  })

  it('leaves the reason off a healthy instance', () => {
    expect(
      instanceObservationOf({ id: INSTANCE, status: 'running', url: 'https://example.test' }),
    ).toEqual({ status: ESandboxStatus.Running })
  })
})
