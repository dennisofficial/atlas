import {
  fleetReleasesOf,
  formatElapsed,
  redundantEndingIds,
  claimSpawn as claimSpawnShared,
  spawnItemsOf as spawnItemsOfShared,
  type SpawnItem as SharedSpawnItem,
  type ToolCall,
} from '@dltech/atlas-client/transcript'
import {
  attachmentsOf,
  EAgentStatus,
  reachesModel,
  type Attachment,
  type Event,
  type EventOfType,
} from '@dltech/atlas-core'

import { ETranscriptKind } from './transcript-kind'

export { SPAWN_TOOL, withInserted } from '@dltech/atlas-client/transcript'

const FAILED_FALLBACK = 'The sub-agent failed'

export type SpawnItem = SharedSpawnItem & { kind: ETranscriptKind.Spawn }

export type ReportItem = {
  kind: ETranscriptKind.Report
  id: string
  agentId: string
  agentType: string
  intent: string
  elapsed: string
  failed: boolean
  ending?: true
  report?: string
  errorText?: string
  attachments?: readonly Attachment[] | undefined
  at?: string | undefined
}

const isSpawnItem = (row: { kind: ETranscriptKind }): row is SpawnItem =>
  row.kind === ETranscriptKind.Spawn

export const anySpawnRunning = (rows: readonly { kind: ETranscriptKind }[]): boolean =>
  rows.some((row) => isSpawnItem(row) && row.status === EAgentStatus.Running)

export const spawnDomId = (agentId: string): string => `agent-spawn-${agentId}`

export const spawnItemsOf = (args: {
  events: readonly Event[]
  lifecycle?: readonly Event[] | undefined
}): SpawnItem[] =>
  spawnItemsOfShared(args).map((item) => ({ kind: ETranscriptKind.Spawn, ...item }))

export const claimSpawn = (args: {
  call: ToolCall
  pool: Map<string, SpawnItem>
}): SpawnItem | undefined => {
  const claimed = claimSpawnShared(args)
  return claimed === undefined ? undefined : { kind: ETranscriptKind.Spawn, ...claimed }
}

const proseOf = (prose: string | undefined): string | undefined =>
  prose === undefined || prose.trim() === '' ? undefined : prose

function elapsedBetween(args: { from: string | undefined; to: string }): string {
  if (args.from === undefined) return ''
  const span = Date.parse(args.to) - Date.parse(args.from)
  return Number.isNaN(span) ? '' : formatElapsed(Math.max(0, span))
}

function reportItemOf(args: {
  event: EventOfType<'agent-reported'> | EventOfType<'agent-ended'>
  startedAt: ReadonlyMap<string, string | undefined>
}): ReportItem | null {
  const { event, startedAt } = args
  const base = {
    kind: ETranscriptKind.Report as const,
    id: event.id as string,
    agentId: event.agentId as string,
    agentType: event.agentType,
    intent: event.intent,
    elapsed: elapsedBetween({
      from: startedAt.get(event.agentId),
      to: event.at,
    }),
    at: event.at,
  }
  const prose = proseOf(event.prose)
  if (event.type === 'agent-reported') {
    const attachments = attachmentsOf(event)
    return {
      ...base,
      failed: false,
      ...(prose === undefined ? {} : { report: prose }),
      ...(attachments.length === 0 ? {} : { attachments }),
    }
  }
  if (event.relayed === false) return null
  const attachments = attachmentsOf(event)
  const captured = attachments.length === 0 ? {} : { attachments }
  if (event.status === EAgentStatus.Failed) {
    return {
      ...base,
      failed: true,
      ending: true,
      errorText: event.failureCause ?? prose ?? FAILED_FALLBACK,
      ...captured,
    }
  }
  return prose === undefined
    ? null
    : { ...base, failed: false, ending: true, report: prose, ...captured }
}

export function reportItemsOf(events: readonly Event[]): Map<string, ReportItem> {
  const startedAt = new Map(
    spawnItemsOfShared({ events }).map((spawn) => [spawn.agentId, spawn.at]),
  )
  const repeated = redundantEndingIds(events)
  const releases = fleetReleasesOf(events)
  const reports = new Map<string, ReportItem>()
  for (const event of events) {
    if (event.type !== 'agent-reported' && event.type !== 'agent-ended') continue
    if (!reachesModel(event)) continue
    if (repeated.has(event.id as string)) continue
    const item = reportItemOf({ event, startedAt })
    if (item === null) continue
    const release =
      event.type === 'agent-ended' && event.held === true ? releases.get(event.agentId) : undefined
    reports.set(item.id, release?.at === undefined ? item : { ...item, at: release.at })
  }
  return reports
}
