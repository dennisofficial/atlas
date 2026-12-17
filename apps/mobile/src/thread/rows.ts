import { type Attachment, isTeammateType } from '@dltech/atlas-core'
import {
  browserSegmentsOf,
  EEntryKind,
  eventIdOfEntryKey,
  type PodStartFacts,
  type ShellCards,
  type SpawnItem,
  type TranscriptEntry,
  type ToolRun,
} from '@dltech/atlas-client/transcript'

import { noticeRowOf } from './notice-rows'
import { shellRowOf } from './spawn-groups'
import {
  EMessageAuthor,
  ERowKind,
  type MessageRow,
  type SessionNameOf,
  type ThreadRow,
} from './row-types'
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
import { picturesIn } from './tool-pictures'
import { type Building, latestStamp, workRowOf } from './work-rows'

export { ENoticeTone } from './notice-fields'
export {
  EMessageAuthor,
  ERowKind,
  type BrowserRow,
  type CommandRow,
  type FoldRow,
  type ImagesRow,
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

export const senderLabelOf = (args: {
  row: MessageRow
  sessionNameOf?: SessionNameOf | undefined
}): string | undefined => {
  if (args.row.caption !== undefined) return args.row.caption
  const senderSessionId = args.row.senderSessionId
  if (senderSessionId === undefined) return undefined
  if (senderSessionId === null) return `From ${args.row.sender ?? 'another session'}`
  const name = args.sessionNameOf?.(senderSessionId)?.trim()
  return `From ${name === undefined || name.length === 0 ? 'another session' : name}`
}

const agentMessageOf = (
  entry: TranscriptEntry,
): { text: string; caption: string; attachments: readonly Attachment[] } | null => {
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded) return null
  if (!isTeammateType(entry.agentType)) return null
  if (entry.kind === EEntryKind.AgentEnded && entry.failed) return null
  const attachments = entry.attachments
  if (entry.report.trim().length === 0 && attachments.length === 0) return null
  return { text: entry.report, caption: entry.caption, attachments }
}

const isRequestEntry = (entry: TranscriptEntry): boolean =>
  entry.kind === EEntryKind.OperatorInput || entry.kind === EEntryKind.OperatorRequest

const settlesCard = (row: ThreadRow): boolean =>
  !(row.kind === ERowKind.Work && row.items.every((item) => item.kind === EEntryKind.ModelThought))

function withBrowserOpen(args: { rows: AnchoredRow[]; working: boolean }): AnchoredRow[] {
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
  const atOfEvent = args.atOf ?? (() => undefined)
  const atOf = (key: string) => atOfEvent(eventIdOfEntryKey(key))
  const latestWakeKey = args.entries.findLast((entry) => entry.kind === EEntryKind.SandboxWake)?.key
  const rows: AnchoredRow[] = []
  const allPool = spawnPoolOf(args.spawns)
  const pool = teammatePoolOf(args.spawns)
  const lastEndingKeys = lastEndingKeyOf(args.entries)
  const claimed: SpawnItem[] = []
  const ended = new Set<string>()
  let anchor: string | undefined
  let building: Building | null = null

  const push = (row: ThreadRow) => rows.push({ row, at: anchor })

  const flush = () => {
    if (building === null) return
    if (building.items.length > 0) rows.push({ row: workRowOf({ building }), at: building.at })
    building = null
  }

  const endTurn = (entry: { endedAt: string; durationMs: number }) => {
    const work = building
    if (work === null) return
    work.endedAt = entry.endedAt
    work.durationMs = entry.durationMs
    work.running = false
    flush()
  }

  const open = (): Building => {
    if (building !== null) return building
    building = {
      items: [],
      at: anchor,
      startedAt: undefined,
      endedAt: undefined,
      durationMs: undefined,
      running: false,
    }
    return building
  }

  for (const entry of args.entries) {
    anchor = atOf(entry.key) ?? anchor
    const agentMessage = agentMessageOf(entry)
    if (agentMessage !== null) {
      flush()
      push({
        kind: ERowKind.Message,
        id: entry.key,
        at: atOf(entry.key),
        author: EMessageAuthor.Atlas,
        text: agentMessage.text,
        streaming: false,
        steer: false,
        attachments: agentMessage.attachments,
        report: true,
        caption: agentMessage.caption,
      })
      continue
    }
    if (entry.kind === EEntryKind.BackgroundShellEnded) {
      const shell = args.shells?.landed.get(eventIdOfEntryKey(entry.key))
      if (shell !== undefined || entry.failed !== true) flush()
      if (shell !== undefined) {
        push(shellRowOf(shell))
        continue
      }
    }
    const ending = currentEndingSpawnOf({ entry, pool: allPool, lastEndingKeys })
    if (ending !== null) {
      ended.add(ending.agentId)
      if (args.landedIds?.has(ending.agentId) === true) {
        flush()
        push(spawnRowOf(ending))
      }
      continue
    }
    switch (entry.kind) {
      case EEntryKind.OperatorSaid:
        flush()
        if (entry.text.trim().length === 0 && entry.attachments.length === 0) continue
        push({
          kind: ERowKind.Message,
          id: entry.key,
          at: atOf(entry.key),
          author: EMessageAuthor.You,
          text: entry.text,
          streaming: false,
          steer: entry.steer,
          attachments: entry.attachments,
          ...(entry.command === undefined
            ? {}
            : { command: { text: entry.command.text, name: entry.command.name } }),
        })
        continue
      case EEntryKind.AgentSaid:
        flush()
        if (entry.text.trim().length === 0 && entry.attachments.length === 0) continue
        push({
          kind: ERowKind.Message,
          id: entry.key,
          at: atOf(entry.key),
          author: EMessageAuthor.Atlas,
          text: entry.text,
          streaming: false,
          steer: false,
          attachments: entry.attachments,
          report: true,
          sender: entry.sender,
          senderSessionId: entry.senderSessionId,
        })
        continue
      case EEntryKind.ModelSaid: {
        flush()
        const attachments = entry.attachments ?? []
        if (entry.muted || (entry.text.trim().length === 0 && attachments.length === 0)) continue
        push({
          kind: ERowKind.Message,
          id: entry.key,
          at: atOf(entry.key),
          author: EMessageAuthor.Atlas,
          text: entry.text,
          streaming: entry.streaming,
          ...(entry.stopped === true ? { stopped: true as const } : {}),
          steer: false,
          attachments,
        })
        continue
      }
      case EEntryKind.ModelThought: {
        if (entry.text.trim().length === 0) continue
        const work = open()
        work.items.push({
          kind: EEntryKind.ModelThought,
          id: entry.key,
          text: entry.text,
          streaming: entry.streaming,
          stopped: entry.stopped === true,
        })
        if (entry.streaming) work.running = true
        continue
      }
      case EEntryKind.ToolsRan: {
        if (entry.run.calls.length === 0) {
          const work = open()
          work.items.push({
            kind: EEntryKind.ToolsRan,
            id: entry.key,
            run: entry.run,
            streaming: entry.streaming,
          })
          if (entry.streaming) work.running = true
          continue
        }
        let segmentIndex = 0
        for (const segment of browserSegmentsOf(entry.run.calls, { active: args.working })) {
          if (segment.kind === 'browser') {
            flush()
            push({
              kind: ERowKind.Browser,
              id: `browser:${segment.group.key}`,
              at: anchor,
              group: segment.group,
              open: true,
            })
            continue
          }
          const calls = claimCallsOf({ calls: segment.calls, pool, claimed })
          if (calls.length === 0) continue
          const work = open()
          work.items.push({
            kind: EEntryKind.ToolsRan,
            id: segmentIndex === 0 ? entry.key : `${entry.key}#${segmentIndex}`,
            run: { ...entry.run, calls },
            streaming: entry.streaming,
          })
          work.startedAt ??= latestStamp(calls.map((call) => call.at))
          work.endedAt = latestStamp([work.endedAt, ...calls.map((call) => call.settledAt)])
          if (entry.streaming) work.running = true
          segmentIndex += 1
        }
        const images = picturesIn(entry.run)
        if (images.length === 0) continue
        flush()
        push({ kind: ERowKind.Images, id: `images:${entry.key}`, images })
        continue
      }
      case EEntryKind.TurnEnded:
        endTurn(entry)
        continue
      case EEntryKind.SignIn:
        flush()
        push({
          kind: ERowKind.SignIn,
          id: entry.key,
          at: atOf(entry.key),
          subject: entry.subject,
          title: entry.title,
          sessionId: entry.sessionId,
          url: entry.url,
          result: entry.result,
          reason: entry.reason,
        })
        continue
      case EEntryKind.Rotated:
        flush()
        push({
          kind: ERowKind.Rotation,
          id: entry.key,
          at: atOf(entry.key),
          text: entry.text,
          handoff: entry.handoff,
          ...(entry.instructions === undefined ? {} : { instructions: entry.instructions }),
        })
        continue
      default: {
        const notice = noticeRowOf({
          entry,
          at: anchor,
          ...(args.pod === undefined ? {} : { pod: args.pod }),
          latest: entry.key === latestWakeKey,
        })
        if (notice === null) continue
        push(isRequestEntry(entry) ? { ...notice, request: true as const } : notice)
        continue
      }
    }
  }

  flush()
  return withSpawnRows({
    rows: withBrowserOpen({ rows, working: args.working }),
    pool,
    claimed,
    extra: landedRestOf({ landedIds: args.landedIds, pool: allPool, rendered: ended }),
  })
}

export type { ToolRun }
