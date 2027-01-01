import {
  EEntryKind,
  eventIdOfEntryKey,
  type PodStartFacts,
  type ShellCards,
  type SpawnItem,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { saidRowOf, teammateRowOf } from './message-rows'
import { noticeRowOf } from './notice-rows'
import { createRowLedger } from './row-ledger'
import { ERowKind, type ThreadRow } from './row-types'
import { shellRowOf } from './spawn-groups'
import {
  type AnchoredRow,
  claimCallsOf,
  currentEndingSpawnOf,
  landedRestOf,
  lastEndingKeyOf,
  spawnPoolOf,
  spawnRowOf,
  teammatePoolOf,
  withSpawnRows,
} from './spawn-rows'
import { addThought, addToolRun } from './work-entries'

export type { ToolRun } from '@dltech/atlas-client/transcript'
export { senderLabelOf } from './message-rows'
export { ENoticeTone } from './notice-fields'
export {
  EMessageAuthor,
  ERowKind,
  type BrowserRow,
  type CommandRow,
  type FoldRow,
  type MessageRow,
  type NoticeRow,
  type RotationRow,
  type SessionNameOf,
  type CardRow,
  type ShellRow,
  type SignInRow,
  type SpawnGroupRow,
  type SpawnRow,
  type ThoughtItem,
  type ThreadRow,
  type ToolsItem,
  type WorkItem,
  type WorkRow,
} from './row-types'
export { startedAtOf } from './work-rows'

const isRequestEntry = (entry: TranscriptEntry): boolean =>
  entry.kind === EEntryKind.OperatorInput || entry.kind === EEntryKind.OperatorRequest

const settlesCard = (row: ThreadRow): boolean =>
  !(row.kind === ERowKind.Work && row.items.every((item) => item.kind === EEntryKind.ModelThought))

function withBrowserOpen(args: { rows: readonly AnchoredRow[]; working: boolean }): AnchoredRow[] {
  const trailing = args.working ? args.rows.findLastIndex(({ row }) => settlesCard(row)) : -1
  return args.rows.map((anchored, index) => {
    if (anchored.row.kind !== ERowKind.Browser) return anchored
    const open = index === trailing
    return { ...anchored, row: { ...anchored.row, open } }
  })
}

export function rowsOf(args: {
  entries: readonly TranscriptEntry[]
  working: boolean
  pod?: PodStartFacts | undefined
  spawns?: readonly SpawnItem[] | undefined
  landedIds?: ReadonlySet<string> | undefined
  shells?: ShellCards | undefined
  atOf?: (id: string) => string | undefined
}): ThreadRow[] {
  const latestWakeKey = args.entries.findLast((entry) => entry.kind === EEntryKind.SandboxWake)?.key
  const ledger = createRowLedger()
  const allPool = spawnPoolOf(args.spawns)
  const pool = teammatePoolOf(args.spawns)
  const lastEndingKeys = lastEndingKeyOf(args.entries)
  const claimed: SpawnItem[] = []
  const ended = new Set<string>()

  for (const entry of args.entries) {
    const at = args.atOf?.(eventIdOfEntryKey(entry.key))
    ledger.moveTo(at)
    const teammateRow = teammateRowOf({ entry, at })
    if (teammateRow !== null) {
      ledger.add(teammateRow)
      continue
    }
    if (entry.kind === EEntryKind.BackgroundShellEnded) {
      const shell = args.shells?.landed.get(eventIdOfEntryKey(entry.key))
      if (shell !== undefined) {
        ledger.add(shellRowOf(shell))
        continue
      }
      if (entry.failed !== true) ledger.closeWork()
    }
    const ending = currentEndingSpawnOf({ entry, pool: allPool, lastEndingKeys })
    if (ending !== null) {
      ended.add(ending.agentId)
      if (args.landedIds?.has(ending.agentId) === true) ledger.add(spawnRowOf(ending))
      continue
    }
    switch (entry.kind) {
      case EEntryKind.OperatorSaid:
      case EEntryKind.AgentSaid:
      case EEntryKind.ModelSaid: {
        ledger.closeWork()
        const row = saidRowOf({ entry, at })
        if (row !== null) ledger.add(row)
        continue
      }
      case EEntryKind.ModelThought:
        addThought({ ledger, entry })
        continue
      case EEntryKind.ToolsRan:
        addToolRun({
          ledger,
          entry,
          working: args.working,
          unclaimedOf: (calls) => claimCallsOf({ calls, pool, claimed }),
        })
        continue
      case EEntryKind.TurnEnded:
        ledger.endTurn(entry)
        continue
      case EEntryKind.SignIn:
        ledger.add({
          kind: ERowKind.SignIn,
          id: entry.key,
          at,
          subject: entry.subject,
          title: entry.title,
          sessionId: entry.sessionId,
          url: entry.url,
          result: entry.result,
          reason: entry.reason,
        })
        continue
      case EEntryKind.Rotated:
        ledger.add({
          kind: ERowKind.Rotation,
          id: entry.key,
          at,
          text: entry.text,
          handoff: entry.handoff,
          ...(entry.instructions === undefined ? {} : { instructions: entry.instructions }),
        })
        continue
      default: {
        const notice = noticeRowOf({
          entry,
          at: ledger.anchor(),
          ...(args.pod === undefined ? {} : { pod: args.pod }),
          latest: entry.key === latestWakeKey,
        })
        if (notice === null) continue
        ledger.add(isRequestEntry(entry) ? { ...notice, request: true as const } : notice)
        continue
      }
    }
  }

  ledger.closeWork()
  return withSpawnRows({
    rows: withBrowserOpen({ rows: ledger.rows, working: args.working }),
    pool,
    claimed,
    extra: landedRestOf({ landedIds: args.landedIds, pool: allPool, rendered: ended }),
  })
}
