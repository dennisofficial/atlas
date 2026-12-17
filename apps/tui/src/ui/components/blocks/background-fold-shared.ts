import {
  ECardMemberKind,
  EEntryKind,
  type TranscriptEntry,
  type TurnPart,
} from '@dltech/atlas-client/transcript'

import { isShellEndingWork, partsOf } from '../../../store/turn-folds'
import type { TranscriptRow } from '../transcript-entries'
import { ESpawnDisplayKind, type SpawnDisplayEntry } from './spawn-entries'

export type Row = SpawnDisplayEntry

export type ReportEntry = Extract<
  TranscriptEntry,
  { kind: EEntryKind.AgentReported | EEntryKind.AgentEnded }
>

export const entryOfRow = (row: TranscriptRow): TranscriptEntry | undefined =>
  row.kind === ESpawnDisplayKind.Entry ? row.entry : undefined

export const isCardRow = (row: Row): row is Extract<Row, { kind: ESpawnDisplayKind.Group }> =>
  row.kind === ESpawnDisplayKind.Group

export const isReportEntry = (entry: TranscriptEntry): entry is ReportEntry =>
  entry.kind === EEntryKind.AgentReported || entry.kind === EEntryKind.AgentEnded

export const isPartEntry = (entry: TranscriptEntry): boolean =>
  entry.kind === EEntryKind.ModelThought ||
  entry.kind === EEntryKind.ToolsRan ||
  entry.kind === EEntryKind.ModelSaid ||
  isShellEndingWork(entry)

export const hasAttachments = (entry: TranscriptEntry): boolean =>
  'attachments' in entry && (entry.attachments?.length ?? 0) > 0

export const partOfRow = (row: Row): TurnPart | undefined => {
  const entry = entryOfRow(row)
  if (entry === undefined || !isPartEntry(entry)) return undefined
  return partsOf([entry])[0]?.part
}

export const reportOfRow = (row: Row): ReportEntry | undefined => {
  const entry = entryOfRow(row)
  return entry !== undefined && isReportEntry(entry) ? entry : undefined
}

export const cardAgentIdsOf = (rows: readonly Row[]): ReadonlySet<string> => {
  const ids = new Set<string>()
  for (const row of rows) {
    if (!isCardRow(row)) continue
    for (const member of row.members) {
      if (member.kind === ECardMemberKind.Agent) ids.add(member.item.agentId)
    }
  }
  return ids
}

export const agentsOfRow = (row: Row): readonly string[] => {
  if (isCardRow(row)) {
    return row.members.flatMap((member) =>
      member.kind === ECardMemberKind.Agent ? [member.item.agentId] : [],
    )
  }
  const report = reportOfRow(row)
  return report === undefined ? [] : [report.agentId]
}

export const reportAbsorbedBy = (args: {
  entry: TranscriptEntry
  agentIds: ReadonlySet<string>
}): boolean => {
  const { entry, agentIds } = args
  if (!isReportEntry(entry)) return false
  if (hasAttachments(entry)) return false
  if (entry.kind === EEntryKind.AgentEnded && entry.failed) return false
  return agentIds.has(entry.agentId)
}

export const absorbedReportOf = (args: { row: Row; agentIds: ReadonlySet<string> }): boolean => {
  const report = reportOfRow(args.row)
  return report !== undefined && reportAbsorbedBy({ entry: report, agentIds: args.agentIds })
}
