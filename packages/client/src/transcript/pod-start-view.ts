import {
  EPodPowerPhase,
  ESandboxWakeStage,
  ESandboxWakeState,
  type SandboxWake,
} from '@dltech/atlas-core'
import type { ESandboxStatus, SessionStatusOutput } from '@dltech/atlas-protocol'

import { wakeDurationOf, wakeWaitLabelOf, wakingLabelOf } from './sandbox-wake-entry'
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
  agent37Status: ESandboxStatus | undefined
}

const nonEmptyOf = (value: string | null | undefined): string | undefined =>
  value === undefined || value === null || value.trim().length === 0 ? undefined : value

export const podStartFactsOf = (
  status: Pick<SessionStatusOutput, 'pod' | 'sandbox'> | undefined,
): PodStartFacts => ({
  phase: status?.pod?.power?.phase,
  sandboxReason: nonEmptyOf(status?.sandbox?.reason),
  agent37Status: status?.sandbox?.status,
})

export const POD_START_SLOW_AFTER_MS = 120_000
export const POD_START_SLOW_NOTE = 'This is taking longer than usual.'
const FALLBACK_AGENT37_STATUS = 'starting'

export const podStartStatusLineOf = (args: {
  pod: PodStartFacts
  elapsedMs: number | undefined
}): string => {
  const { pod, elapsedMs } = args
  const status = pod.agent37Status ?? FALLBACK_AGENT37_STATUS
  const wait = elapsedMs === undefined ? '' : wakeWaitLabelOf(elapsedMs)
  const forPart = wait === '' ? '' : ` for ${wait}`
  const parts = [`Agent37 reports the pod ${status}${forPart}.`]
  if (elapsedMs !== undefined && elapsedMs >= POD_START_SLOW_AFTER_MS) {
    parts.push(POD_START_SLOW_NOTE)
  }
  if (pod.sandboxReason !== undefined) parts.push(`Agent37 note: ${pod.sandboxReason}`)
  return parts.join(' ')
}

export const POD_DEADLINE_NO_REASON =
  'Agent37 reports the pod running, but Atlas could not reach it.'
export const POD_DEADLINE_RETRY = 'Send a message or press Start pod to try again.'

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
  replacePod: boolean
  report: string | undefined
  tone: EWakeRowTone
}

const DEADLINE_BODY = `${POD_DEADLINE_NO_REASON} ${POD_DEADLINE_RETRY}`

const retryOf = (args: { latest: boolean; pod: PodStartFacts }): EWakeRowAction | undefined =>
  args.latest &&
  args.pod.phase !== EPodPowerPhase.Running &&
  args.pod.phase !== EPodPowerPhase.Starting
    ? EWakeRowAction.Retry
    : undefined

const rowOf = (args: {
  entry: SandboxWakeEntry
  fields: Omit<WakeRowView, 'report' | 'startedAt' | 'working' | 'replacePod'>
  replacePod?: boolean | undefined
}): WakeRowView => ({
  ...args.fields,
  working: false,
  startedAt: undefined,
  replacePod: args.replacePod === true,
  report: args.entry.report,
})

const elapsedOf = (args: { startedAt: string; now: number }): number | undefined => {
  const started = Date.parse(args.startedAt)
  return Number.isNaN(started) ? undefined : args.now - started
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
      replacePod: true,
    })
  }
  const elapsedMs = elapsedOf({ startedAt: entry.startedAt, now })
  return {
    state: ESandboxWakeState.Waking,
    title: wakingLabelOf({ label: entry.text, startedAt: entry.startedAt, now }),
    body: podStartStatusLineOf({ pod, elapsedMs }),
    working: true,
    startedAt: entry.startedAt,
    action: undefined,
    replacePod: args.latest && elapsedMs !== undefined && elapsedMs >= POD_START_SLOW_AFTER_MS,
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
  const replacePod = action !== undefined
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
      replacePod,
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
      replacePod,
    })
  }
  if (entry.failure === 'deadline') {
    return rowOf({
      entry,
      fields: {
        state: ESandboxWakeState.Failed,
        title:
          entry.durationMs === undefined
            ? 'Atlas stopped waiting for the pod'
            : `Atlas stopped waiting for the pod after ${wakeDurationOf(entry.durationMs)}`,
        body: DEADLINE_BODY,
        tone: EWakeRowTone.Attention,
        action,
      },
      replacePod,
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
    replacePod,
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

export const podStartHintShowsOf = (phase: EPodPowerPhase | undefined): boolean =>
  phase === EPodPowerPhase.Starting || phase === EPodPowerPhase.Stopping

export const podStartHintOf = (args: {
  pod: PodStartFacts
  openWake: Pick<SandboxWake, 'startedAt'> | undefined
  now: number
}): string | undefined => {
  const { pod, openWake, now } = args
  if (!podStartHintShowsOf(pod.phase) || openWake === undefined) return undefined
  return podStartStatusLineOf({ pod, elapsedMs: elapsedOf({ startedAt: openWake.startedAt, now }) })
}
