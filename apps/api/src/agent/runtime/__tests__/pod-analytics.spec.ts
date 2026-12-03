import { describe, expect, it } from 'bun:test'

import type { ProductAnalytics, ProductAnalyticsProperties } from '@dltech/atlas-observability'

import { EPodStart } from '@dltech/atlas-pods/sandbox/sandbox-provider'

import { EWakeFailure, EWakeStage } from '@dltech/atlas-pods/sandbox/wake-failure'

import { daemonRestartedOf, podAnalyticsOf, podStartedOf, podWakeFailedOf } from '../pod-analytics'

type Captured = { userId: string; event: string; properties?: ProductAnalyticsProperties }

const recorder = (fail = false) => {
  const captured: Captured[] = []
  const analytics: ProductAnalytics = {
    capture: (args) => {
      if (fail) throw new Error('the analytics client is down')
      captured.push(args)
    },
    flush: async () => undefined,
  }
  return { captured, analytics }
}

describe('podAnalyticsOf', () => {
  it('is absent when the host has no product analytics', () => {
    expect(podAnalyticsOf({ analytics: undefined, userId: 'user-1' })).toBeUndefined()
  })

  it('captures under the session user id', () => {
    const { captured, analytics } = recorder()
    podAnalyticsOf({ analytics, userId: 'user-1' })?.capture({
      event: 'quality review completed',
      properties: { status: 'completed' },
    })

    expect(captured).toEqual([
      { userId: 'user-1', event: 'quality review completed', properties: { status: 'completed' } },
    ])
  })

  it('swallows a client that throws', () => {
    const { analytics } = recorder(true)
    const pod = podAnalyticsOf({ analytics, userId: 'user-1' })
    expect(() => pod?.capture({ event: 'e', properties: {} })).not.toThrow()
  })
})

describe('podStartedOf', () => {
  it('reports a started pod with its reason, its session and its wake time', () => {
    expect(
      podStartedOf({
        start: EPodStart.Created,
        sessionId: 'session-1',
        wakeMs: 1234,
      }),
    ).toEqual({
      event: 'pod_started',
      properties: {
        reason: EPodStart.Created,
        session_id: 'session-1',
        wake_ms: 1234,
      },
    })
  })

  it('includes the provider wake stages when supplied', () => {
    expect(
      podStartedOf({
        start: EPodStart.Woke,
        sessionId: 'session-1',
        wakeMs: 4_000,
        stages: { instanceStartMs: 1_200, daemonReadyMs: 2_500 },
      }),
    ).toMatchObject({
      properties: { instance_start_ms: 1_200, daemon_ready_ms: 2_500 },
    })
  })

  it('includes the start, running, settle, create, retry and sleep stage timings', () => {
    expect(
      podStartedOf({
        start: EPodStart.Created,
        sessionId: 'session-1',
        wakeMs: 9_000,
        stages: {
          instanceStartMs: 4_000,
          daemonReadyMs: 500,
          settleWaitMs: 20,
          startCallMs: 3_000,
          startRetries: 3,
          runningWaitMs: 1_000,
          createCallMs: 2_000,
          createRunningMs: 1_500,
          retries: 4,
          sleptForMs: 26_780_000,
        },
      })?.properties,
    ).toEqual({
      reason: EPodStart.Created,
      session_id: 'session-1',
      wake_ms: 9_000,
      instance_start_ms: 4_000,
      daemon_ready_ms: 500,
      settle_wait_ms: 20,
      start_call_ms: 3_000,
      start_retries: 3,
      running_wait_ms: 1_000,
      create_call_ms: 2_000,
      create_running_ms: 1_500,
      retries: 4,
      slept_for_ms: 26_780_000,
    })
  })

  it('stays quiet for a pod that was already running or reported nothing', () => {
    const base = { sessionId: 'session-1', wakeMs: 5 }
    expect(podStartedOf({ ...base, start: EPodStart.Running })).toBeUndefined()
    expect(podStartedOf({ ...base, start: undefined })).toBeUndefined()
  })
})

describe('daemonRestartedOf', () => {
  it('reports a daemon restart with no wake time', () => {
    expect(daemonRestartedOf({ sessionId: 'session-1' })).toEqual({
      event: 'pod_started',
      properties: { reason: 'daemon_restart', session_id: 'session-1' },
    })
  })
})

describe('podWakeFailedOf', () => {
  const report = {
    reason: EWakeFailure.Deadline,
    stage: EWakeStage.Instance,
    instanceId: 'inst-1',
    elapsedMs: 300_000,
    retries: 60,
    lastStatus: 409,
    lastCode: 'try_again',
    error: 'did not finish waking',
  }

  it('reports where and why the wake failed with the instance, retries and last answer', () => {
    expect(podWakeFailedOf({ report, sessionId: 'session-1', wakeMs: 300_010 })).toEqual({
      event: 'pod_wake_failed',
      properties: {
        session_id: 'session-1',
        reason: 'deadline',
        stage: 'instance',
        wake_ms: 300_010,
        elapsed_ms: 300_000,
        retries: 60,
        instance_id: 'inst-1',
        last_status: 409,
        last_code: 'try_again',
      },
    })
  })

  it('leaves out the instance and last answer when there were none', () => {
    const { properties } = podWakeFailedOf({
      report: {
        ...report,
        instanceId: undefined,
        lastStatus: undefined,
        lastCode: undefined,
        retries: 0,
      },
      sessionId: 'session-1',
      wakeMs: 5,
    })

    expect(Object.keys(properties)).not.toContain('error')
    expect(Object.keys(properties)).not.toContain('instance_id')
    expect(Object.keys(properties)).not.toContain('last_status')
    expect(Object.keys(properties)).not.toContain('last_code')
  })
})
