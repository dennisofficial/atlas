import {
  EPodStart,
  type DaemonEndpoint,
  type WakeStages,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import type { WakeFailureReport } from '@dltech/atlas-pods/sandbox/wake-failure'
import type { PodAnalytics } from '@dltech/atlas-plugin-sdk'
import type { ProductAnalytics } from '@dltech/atlas-observability'

export type PodAnalyticsEvent = {
  event: string
  properties: Readonly<Record<string, string | number>>
}

export const podStartedOf = (args: {
  start: EPodStart | undefined
  sessionId: string
  wakeMs: number
  stages?: DaemonEndpoint['stages']
}): PodAnalyticsEvent | undefined => {
  if (args.start === undefined || args.start === EPodStart.Running) return undefined
  return {
    event: 'pod_started',
    properties: {
      reason: args.start,
      session_id: args.sessionId,
      wake_ms: args.wakeMs,
      ...stagePropertiesOf(args.stages),
    },
  }
}

const STAGE_PROPERTIES: ReadonlyArray<readonly [keyof WakeStages, string]> = [
  ['instanceStartMs', 'instance_start_ms'],
  ['daemonReadyMs', 'daemon_ready_ms'],
  ['settleWaitMs', 'settle_wait_ms'],
  ['startCallMs', 'start_call_ms'],
  ['startRetries', 'start_retries'],
  ['runningWaitMs', 'running_wait_ms'],
  ['createCallMs', 'create_call_ms'],
  ['createRunningMs', 'create_running_ms'],
  ['retries', 'retries'],
  ['sleptForMs', 'slept_for_ms'],
]

const stagePropertiesOf = (stages: WakeStages | undefined): Record<string, number> => {
  const properties: Record<string, number> = {}
  for (const [key, name] of STAGE_PROPERTIES) {
    const value = stages?.[key]
    if (value !== undefined) properties[name] = value
  }
  return properties
}

export const podWakeFailedOf = (args: {
  report: WakeFailureReport
  sessionId: string
  wakeMs: number
}): PodAnalyticsEvent => ({
  event: 'pod_wake_failed',
  properties: {
    session_id: args.sessionId,
    reason: args.report.reason,
    stage: args.report.stage,
    wake_ms: args.wakeMs,
    elapsed_ms: args.report.elapsedMs,
    retries: args.report.retries,
    error: args.report.error,
    ...(args.report.instanceId === undefined ? {} : { instance_id: args.report.instanceId }),
    ...(args.report.lastStatus === undefined ? {} : { last_status: args.report.lastStatus }),
    ...(args.report.lastCode === undefined ? {} : { last_code: args.report.lastCode }),
  },
})

export const daemonRestartedOf = (args: { sessionId: string }): PodAnalyticsEvent => ({
  event: 'pod_started',
  properties: { reason: 'daemon_restart', session_id: args.sessionId },
})

export const podLifecycleCaptureOf = (args: {
  analytics: PodAnalytics | undefined
  sessionId: string
}): {
  woke(report: {
    start: EPodStart | undefined
    wakeMs: number
    stages?: DaemonEndpoint['stages']
  }): void
  wakeFailed(failure: { report: WakeFailureReport; wakeMs: number }): void
  greeted(hello: { restart: boolean }): void
} => {
  const capture = (event: PodAnalyticsEvent | undefined): void => {
    if (event !== undefined) args.analytics?.capture(event)
  }
  const { sessionId } = args
  return {
    woke: (report) => capture(podStartedOf({ ...report, sessionId })),
    wakeFailed: (failure) => capture(podWakeFailedOf({ ...failure, sessionId })),
    greeted: ({ restart }) => {
      if (restart) capture(daemonRestartedOf({ sessionId }))
    },
  }
}

export const podAnalyticsOf = (args: {
  analytics: ProductAnalytics | undefined
  userId: string
}): PodAnalytics | undefined => {
  const analytics = args.analytics
  if (analytics === undefined) return undefined
  return {
    capture: ({ event, properties }) => {
      try {
        analytics.capture({ userId: args.userId, event, properties })
      } catch {}
    },
  }
}
