import {
  ESandboxWakeStage,
  ESandboxWakeState,
  sleepAgeLabelOf,
  type Event,
  type SandboxWake,
} from '@dltech/atlas-core'

import { EAuthor, EEntryKind, type SandboxWakeEntry } from './transcript-model'

const SECONDS_PER_MINUTE = 60
const ROUND_UP_FROM_SECONDS = 120
const DECIMAL_BELOW_MS = 10_000
const LONG_SLEEP_MS = 6 * 60 * 60 * 1000
const WAKING_LABEL = 'Waking sandbox…'

export const wakeDurationOf = (durationMs: number): string => {
  if (durationMs < DECIMAL_BELOW_MS) return `${(durationMs / 1000).toFixed(1)} s`
  const seconds = Math.round(durationMs / 1000)
  if (seconds <= ROUND_UP_FROM_SECONDS) return `${seconds} s`
  return `${Math.floor(seconds / SECONDS_PER_MINUTE)} min ${seconds % SECONDS_PER_MINUTE} s`
}

export const wakeWaitLabelOf = (elapsedMs: number): string => {
  const seconds = Math.floor(Math.max(0, elapsedMs) / 1000)
  if (seconds < 1) return ''
  if (seconds <= ROUND_UP_FROM_SECONDS) return `${seconds} s`
  return `${Math.floor(seconds / SECONDS_PER_MINUTE)} min ${seconds % SECONDS_PER_MINUTE} s`
}

export const wakeElapsedLabelOf = (args: { startedAt: string; now: number }): string => {
  const started = Date.parse(args.startedAt)
  if (Number.isNaN(started)) return ''
  return wakeWaitLabelOf(args.now - started)
}

export const wakingLabelOf = (args: { label?: string; startedAt: string; now: number }): string => {
  const label = args.label ?? WAKING_LABEL
  const elapsed = wakeElapsedLabelOf(args)
  return elapsed === '' ? label : `${label} ${elapsed}`
}

export const wakeEntryLabelOf = (args: {
  entry: Pick<SandboxWakeEntry, 'state' | 'startedAt' | 'text'>
  now: number
}): string =>
  args.entry.state === ESandboxWakeState.Waking
    ? wakingLabelOf({ label: args.entry.text, startedAt: args.entry.startedAt, now: args.now })
    : args.entry.text

export const wakeLabelOf = (
  wake: Pick<SandboxWake, 'state' | 'stage' | 'durationMs' | 'sleptForMs'>,
): string => {
  if (wake.state === ESandboxWakeState.Waking) {
    return wake.sleptForMs !== undefined && wake.sleptForMs >= LONG_SLEEP_MS
      ? `Waking sandbox after ${sleepAgeLabelOf(wake.sleptForMs)} asleep, this can take a few minutes…`
      : WAKING_LABEL
  }
  if (wake.state === ESandboxWakeState.Failed) {
    return wake.stage === ESandboxWakeStage.Setup ? 'Sandbox setup failed' : 'Sandbox wake failed'
  }
  if (wake.state === ESandboxWakeState.Interrupted) return 'Sandbox wake interrupted'
  return wake.durationMs === undefined
    ? 'Woke sandbox'
    : `Woke sandbox in ${wakeDurationOf(wake.durationMs)}`
}

export const sandboxWakeEntryOf = (args: { key: string; wake: SandboxWake }): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: args.key,
  text: wakeLabelOf(args.wake),
  state: args.wake.state,
  provider: args.wake.provider,
  startedAt: args.wake.startedAt,
  stage: args.wake.stage,
  sleptForMs: args.wake.sleptForMs,
  durationMs: args.wake.durationMs,
  reason: args.wake.reason,
  report: args.wake.report,
  failure: args.wake.failure,
  sandboxReason: args.wake.sandboxReason,
})

export const SANDBOX_WAKE_EVENT_TYPE = 'sandbox-wake'

export const carriedWakeOf = (event: Event): SandboxWake | null => {
  const carried: { type: string; wake?: SandboxWake } = event
  if (carried.type !== SANDBOX_WAKE_EVENT_TYPE) return null
  return carried.wake ?? null
}
