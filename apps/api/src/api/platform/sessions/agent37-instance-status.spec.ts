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
  it('never carries the reason of a status Agent37 reports as still starting', () => {
    expect(
      instanceObservationOf({
        id: INSTANCE,
        status: 'waking',
        url: 'https://example.test',
        status_reason: { code: 'timeout', message: 'boot timed out', at: 1_796_236_934 },
      }),
    ).toEqual({ status: ESandboxStatus.Waking })
  })

  it.each([ESandboxStatus.Sleeping, ESandboxStatus.Stopped])(
    'carries the reason a %s instance went to sleep with',
    (status) => {
      expect(
        instanceObservationOf({
          id: INSTANCE,
          status,
          url: 'https://example.test',
          slept_at: 1_796_236_934,
          status_reason: { code: 'timeout', message: 'boot timed out', at: 1_796_236_934 },
        }),
      ).toEqual({ status, reason: 'boot timed out' })
    },
  )

  it.each([undefined, null])(
    'leaves the reason off an instance whose slept_at is %s',
    (slept_at) => {
      expect(
        instanceObservationOf({
          id: INSTANCE,
          status: 'sleeping',
          url: 'https://example.test',
          ...(slept_at === undefined ? {} : { slept_at }),
          status_reason: { code: 'timeout', message: 'boot timed out', at: 1_796_236_934 },
        }),
      ).toEqual({ status: ESandboxStatus.Sleeping })
    },
  )

  it.each([ESandboxStatus.Running, ESandboxStatus.Stopping, ESandboxStatus.Deleted])(
    'leaves the reason off a %s instance, even one stamped after it slept',
    (status) => {
      expect(
        instanceObservationOf({
          id: INSTANCE,
          status,
          url: 'https://example.test',
          slept_at: 1_796_236_934,
          status_reason: { code: 'timeout', message: 'boot timed out', at: 1_796_236_934 },
        }),
      ).toEqual({ status })
    },
  )

  it('carries the reason of a failed instance even when it was stamped before the instance slept', () => {
    expect(
      instanceObservationOf({
        id: INSTANCE,
        status: 'failed',
        url: 'https://example.test',
        slept_at: 1_796_237_000,
        status_reason: { code: 'timeout', message: 'boot timed out', at: 1_796_236_934 },
      }),
    ).toEqual({ status: ESandboxStatus.Failed, reason: 'boot timed out' })
  })

  it('leaves a reason stamped before the instance slept off the row', () => {
    expect(
      instanceObservationOf({
        id: INSTANCE,
        status: 'sleeping',
        url: 'https://example.test',
        slept_at: 1_796_237_000,
        status_reason: { code: 'timeout', message: 'boot timed out', at: 1_796_236_934 },
      }),
    ).toEqual({ status: ESandboxStatus.Sleeping })
  })

  it('names a failed instance Agent37 gave no reason for', () => {
    expect(
      instanceObservationOf({ id: INSTANCE, status: 'failed', url: 'https://example.test' }),
    ).toEqual({ status: ESandboxStatus.Failed, reason: 'Agent37 reports the instance failed' })
  })

  it('leaves the reason off a healthy instance', () => {
    expect(
      instanceObservationOf({ id: INSTANCE, status: 'running', url: 'https://example.test' }),
    ).toEqual({ status: ESandboxStatus.Running })
  })
})
