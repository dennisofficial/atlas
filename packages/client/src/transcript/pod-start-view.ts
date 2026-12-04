import {
  EPodPowerPhase,
  ESandboxWakeStage,
  ESandboxWakeState,
  type SandboxWake,
} from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { wakeDurationOf, wakingLabelOf } from './sandbox-wake-entry'
import type { SandboxWakeEntry } from './transcript-model'

export const POD_START_FAILED_TITLE = "Agent37 couldn't start this pod"
export const POD_FILES_SAFE = 'Your files are safe.'
export const POD_START_FAILED_NO_REASON = 'Agent37 reports the pod failed.'

const failedReasonOf = (reason: string | undefined): string => {
  const trimmed = reason?.trim()
  return trimmed === undefined || trimmed.length === 0 ? POD_START_FAILED_NO_REASON : trimmed
}

export const podStartFailedBodyOf = (reason: string | undefined): string =>
  `${failedReasonOf(reason)} ${POD_FILES_SAFE}`

export type PodStartFacts = {
  phase: EPodPowerPhase | undefined
  sandboxReason: string | undefined
}

const nonEmptyOf = (value: string | null | undefined): string | undefined =>
  value === undefined || value === null || value.trim().length === 0 ? undefined : value

export const podStartFactsOf = (
  status: Pick<SessionStatusOutput, 'pod' | 'sandbox'> | undefined,
): PodStartFacts => ({
  phase: status?.pod?.power?.phase,
  sandboxReason: nonEmptyOf(status?.sandbox?.reason),
})

export const POD_START_SLOW_AFTER_MS = 120_000
export const POD_START_SLOW_HINT =
  'Agent37 is still starting the pod. This is taking longer than usual.'

export enum EWakeRowAction {
  Retry = 'retry',
}

export enum EWakeRowTone {
  Quiet = 'quiet',
  Ok = 'ok',
  Attention = 'attention',
  Failed = 'failed',
}

export type WakeRowView = {
  state: ESandboxWakeState
  title: string
  body: string
  working: boolean
  startedAt: string | undefined
  action: EWakeRowAction | undefined
  report: string | undefined
  tone: EWakeRowTone
}

const TIMEOUT_BODY =
  'Agent37 was still starting it. Send a message or press Start pod to check again.'

const retryOf = (args: { latest: boolean; pod: PodStartFacts }): EWakeRowAction | undefined =>
  args.latest &&
  args.pod.phase !== EPodPowerPhase.Running &&
  args.pod.phase !== EPodPowerPhase.Starting
    ? EWakeRowAction.Retry
    : undefined

const rowOf = (args: {
  entry: SandboxWakeEntry
  fields: Omit<WakeRowView, 'report' | 'startedAt' | 'working'>
}): WakeRowView => ({
  ...args.fields,
  working: false,
  startedAt: undefined,
  report: args.entry.report,
})

const slowOf = (args: { startedAt: string; now: number }): boolean => {
  const started = Date.parse(args.startedAt)
  return !Number.isNaN(started) && args.now - started >= POD_START_SLOW_AFTER_MS
}

const wakingRowOf = (args: {
  entry: SandboxWakeEntry
  pod: PodStartFacts
  latest: boolean
  now: number
}): WakeRowView => {
  const { entry, pod, now } = args
  if (args.latest && pod.phase === EPodPowerPhase.Failed) {
    return rowOf({
      entry,
      fields: {
        state: ESandboxWakeState.Failed,
        title: POD_START_FAILED_TITLE,
        body: podStartFailedBodyOf(pod.sandboxReason),
        tone: EWakeRowTone.Failed,
        action: EWakeRowAction.Retry,
      },
    })
  }
  return {
    state: ESandboxWakeState.Waking,
    title: wakingLabelOf({ label: entry.text, startedAt: entry.startedAt, now }),
    body: slowOf({ startedAt: entry.startedAt, now }) ? POD_START_SLOW_HINT : '',
    working: true,
    startedAt: entry.startedAt,
    action: undefined,
    report: entry.report,
    tone: EWakeRowTone.Quiet,
  }
}

const failedRowOf = (args: {
  entry: SandboxWakeEntry
  pod: PodStartFacts
  latest: boolean
}): WakeRowView => {
  const { entry, pod, latest } = args
  const action = retryOf({ latest, pod })
  if (entry.stage === ESandboxWakeStage.Setup) {
    return rowOf({
      entry,
      fields: {
        state: ESandboxWakeState.Failed,
        title: 'Sandbox setup failed',
        body: entry.reason ?? '',
        tone: EWakeRowTone.Failed,
        action,
      },
    })
  }
  if (entry.failure === 'provider' || entry.sandboxReason !== undefined) {
    return rowOf({
      entry,
      fields: {
        state: ESandboxWakeState.Failed,
        title: POD_START_FAILED_TITLE,
        body: podStartFailedBodyOf(entry.sandboxReason),
        tone: EWakeRowTone.Failed,
        action,
      },
    })
  }
  if (entry.failure === 'deadline') {
    return rowOf({
      entry,
      fields: {
        state: ESandboxWakeState.Failed,
        title:
          entry.durationMs === undefined
            ? 'Stopped waiting for the pod'
            : `Stopped waiting for the pod after ${wakeDurationOf(entry.durationMs)}`,
        body: TIMEOUT_BODY,
        tone: EWakeRowTone.Attention,
        action,
      },
    })
  }
  return rowOf({
    entry,
    fields: {
      state: ESandboxWakeState.Failed,
      title: 'Sandbox wake failed',
      body: entry.reason ?? '',
      tone: EWakeRowTone.Failed,
      action,
    },
  })
}

export const wakeRowViewOf = (args: {
  entry: SandboxWakeEntry
  latest: boolean
  pod: PodStartFacts
  now: number
}): WakeRowView => {
  const { entry } = args
  if (entry.state === ESandboxWakeState.Waking) return wakingRowOf(args)
  if (entry.state === ESandboxWakeState.Failed) return failedRowOf(args)
  return rowOf({
    entry,
    fields: {
      state: entry.state,
      title: entry.text,
      body: '',
      tone: entry.state === ESandboxWakeState.Ready ? EWakeRowTone.Ok : EWakeRowTone.Attention,
      action: undefined,
    },
  })
}

export const podStartHintOf = (args: {
  pod: PodStartFacts
  openWake: Pick<SandboxWake, 'startedAt'> | undefined
  now: number
}): string | undefined => {
  const { pod, openWake, now } = args
  if (pod.phase !== EPodPowerPhase.Starting || openWake === undefined) return undefined
  return slowOf({ startedAt: openWake.startedAt, now }) ? POD_START_SLOW_HINT : undefined
}
