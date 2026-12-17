import { ESandboxWakeState } from '@dltech/atlas-core'
import { EShellTone, spawnRunning, type ShellCardItem } from '@dltech/atlas-client/transcript'

import { anySpawnRunning } from './transcript-agents'
import type { SpawnItem } from './transcript-agents'
import { ETranscriptKind, type TranscriptRow } from './transcript'
import { useNow } from './use-now'

const wakeRowOpenIn = (items: readonly TranscriptRow[]): boolean =>
  items.some(
    (row) =>
      row.kind === ETranscriptKind.Notice &&
      row.wakeLatest === true &&
      row.wake?.state === ESandboxWakeState.Waking,
  )

type TranscriptClockFacts = {
  items: readonly TranscriptRow[]
  working: boolean
  spawns?: readonly SpawnItem[]
  shells?: readonly ShellCardItem[]
}

export const transcriptClockTicks = (args: TranscriptClockFacts): boolean =>
  args.working ||
  wakeRowOpenIn(args.items) ||
  anySpawnRunning(args.items) ||
  (args.spawns ?? []).some(spawnRunning) ||
  (args.shells ?? []).some((shell) => shell.tone === EShellTone.Running)

export const useTranscriptNow = (args: TranscriptClockFacts): number =>
  useNow(transcriptClockTicks(args))
