import { ESandboxWakeState } from '@dltech/atlas-core'

import { anySpawnRunning } from './transcript-agents'
import { ETranscriptKind, type TranscriptRow } from './transcript'
import { useNow } from './use-now'

const wakeRowOpenIn = (items: readonly TranscriptRow[]): boolean =>
  items.some(
    (row) =>
      row.kind === ETranscriptKind.Notice &&
      row.wakeLatest === true &&
      row.wake?.state === ESandboxWakeState.Waking,
  )

export const transcriptClockTicks = (args: {
  items: readonly TranscriptRow[]
  working: boolean
}): boolean => args.working || wakeRowOpenIn(args.items) || anySpawnRunning(args.items)

export const useTranscriptNow = (args: {
  items: readonly TranscriptRow[]
  working: boolean
}): number => useNow(transcriptClockTicks(args))
