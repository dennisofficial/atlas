import {
  EWakeRowAction,
  type PodStartFacts,
  type SandboxWakeEntry,
  podStartFactsOf,
  podStartHintOf,
  type WakeRowView,
  wakeRowViewOf,
} from '@dltech/atlas-client/transcript'
import { ESandboxWakeState } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { EEntryKind, type TranscriptEntry } from '../store'

export const WAKE_RETRY_HINT = 'press /wake to retry'

export const WAKE_RETRY_HINT_WITH_KEY = 'press r or /wake to retry'

export const REPLACE_POD_HINT = 'press R to replace the pod'

export type PodStartSignal = {
  pod: PodStartFacts
  retryHint: string
  startLine: string | undefined
  replacePod: boolean
}

export const wakeActionHintOf = (args: {
  row: Pick<WakeRowView, 'action' | 'replacePod'>
  retryHint: string
}): string => {
  const retry = args.row.action === EWakeRowAction.Retry ? args.retryHint : ''
  if (!args.row.replacePod || retry === '') return retry
  return `${retry}, R to replace the pod`
}

export const latestWakeOf = (entries: readonly TranscriptEntry[]): SandboxWakeEntry | undefined => {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry?.kind === EEntryKind.SandboxWake) return entry
  }
  return undefined
}

const openWakeOf = (entries: readonly TranscriptEntry[]): { startedAt: string } | undefined => {
  const wake = latestWakeOf(entries)
  return wake?.state === ESandboxWakeState.Waking ? { startedAt: wake.startedAt } : undefined
}

export const podStartSignalOf = (args: {
  status: Pick<SessionStatusOutput, 'pod' | 'sandbox'> | undefined
  entries: readonly TranscriptEntry[]
  now: number
  retryHint: string
}): PodStartSignal => {
  const pod = podStartFactsOf(args.status)
  const wake = latestWakeOf(args.entries)
  return {
    pod,
    retryHint: args.retryHint,
    startLine: podStartHintOf({ pod, openWake: openWakeOf(args.entries), now: args.now }),
    replacePod:
      wake !== undefined &&
      wakeRowViewOf({ entry: wake, latest: true, pod, now: args.now }).replacePod,
  }
}
