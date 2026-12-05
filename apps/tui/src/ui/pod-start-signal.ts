import {
  type PodStartFacts,
  type SandboxWakeEntry,
  podStartFactsOf,
  podStartHintOf,
} from '@dltech/atlas-client/transcript'
import { ESandboxWakeState } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { EEntryKind, type TranscriptEntry } from '../store'

export const WAKE_RETRY_HINT = 'press /wake to retry'

export const WAKE_RETRY_HINT_WITH_KEY = 'press r or /wake to retry'

export type PodStartSignal = {
  pod: PodStartFacts
  retryHint: string
  startLine: string | undefined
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
  return {
    pod,
    retryHint: args.retryHint,
    startLine: podStartHintOf({ pod, openWake: openWakeOf(args.entries), now: args.now }),
  }
}
