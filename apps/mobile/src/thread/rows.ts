import { type Attachment } from '@dltech/atlas-core'
import {
  claimSpawn,
  EEntryKind,
  eventIdOfEntryKey,
  type FilesChanged,
  formatElapsed,
  type SpawnItem,
  type ToolCall,
  type ToolRun,
  type TranscriptEntry,
  withInserted,
} from '@dltech/atlas-client/transcript'
import { isTeammateType } from '@dltech/atlas-core'

import { type ENoticeTone, noticeFieldsOf } from './notice-fields'
import {
  EMessageAuthor,
  ERowKind,
  type MessageRow,
  type NoticeRow,
  type SessionNameOf,
  type SpawnRow,
  type ThreadRow,
  type WorkItem,
  type WorkRow,
} from './row-types'
import { picturesIn } from './tool-pictures'

export { ENoticeTone } from './notice-fields'
export {
  EMessageAuthor,
  ERowKind,
  type CommandRow,
  type FoldRow,
  type ImagesRow,
  type MessageRow,
  type NoticeRow,
  type RotationRow,
  type SessionNameOf,
  type SignInRow,
  type SpawnRow,
  type ThoughtItem,
  type ThreadRow,
  type ToolsItem,
  type WorkItem,
  type WorkRow,
} from './row-types'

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

const stampOf = (value: string | undefined | null): number | undefined => {
  if (value === undefined || value === null) return undefined
  const stamp = Date.parse(value)
  return Number.isNaN(stamp) ? undefined : stamp
}

const latestStamp = (values: ReadonlyArray<string | undefined | null>): string | undefined =>
  values.reduce<string | undefined>((latest, value) => {
    if (value === undefined || value === null) return latest
    if (latest === undefined) return value
    const current = stampOf(latest)
    const candidate = stampOf(value)
    if (current === undefined || candidate === undefined) return latest
    return candidate > current ? value : latest
  }, undefined)

const isBlank = (fields: { title: string; body: string }): boolean =>
  fields.title.trim().length === 0 && fields.body.trim().length === 0

const sortKeyOf = (row: ThreadRow): string | undefined => {
  if (row.kind === ERowKind.Work) return row.startedAt
  return 'at' in row ? row.at : undefined
}

const stepsIn = (item: WorkItem): number =>
  item.kind === EEntryKind.ModelThought ? 1 : item.run.calls.length

type Building = {
  items: WorkItem[]
  startedAt: string | undefined
  endedAt: string | undefined
  durationMs: number | undefined
  running: boolean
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

const noticeOf = (args: {
  id: string
  at: string | undefined
  title: string
  body?: string
  tone: ENoticeTone
  working?: true
  copyText?: string
  attachments?: readonly Attachment[]
  files?: FilesChanged
}): NoticeRow => ({
  kind: ERowKind.Notice,
  id: args.id,
  at: args.at,
  title: args.title,
  body: args.body ?? '',
  tone: args.tone,
  ...(args.working === undefined ? {} : { working: true as const }),
  ...(args.copyText === undefined ? {} : { copyText: args.copyText }),
  ...(args.attachments === undefined ? {} : { attachments: args.attachments }),
  ...(args.files === undefined ? {} : { files: args.files }),
})

const reportAttachmentsOf = (entry: TranscriptEntry): { attachments?: readonly Attachment[] } => {
  if (entry.kind !== EEntryKind.AgentReported && entry.kind !== EEntryKind.AgentEnded) return {}
  return entry.attachments.length === 0 ? {} : { attachments: entry.attachments }
}

const elapsedOf = (args: { building: Building; now: number }): string => {
  if (args.building.durationMs !== undefined) return formatElapsed(args.building.durationMs)
  const startedAt = stampOf(args.building.startedAt)
  if (startedAt === undefined) return ''
  const endedAt = args.building.running ? args.now : (stampOf(args.building.endedAt) ?? args.now)
  return formatElapsed(Math.max(0, endedAt - startedAt))
}

const workRowOf = (args: { building: Building; now: number }): WorkRow => ({
  kind: ERowKind.Work,
  id: `work:${args.building.items[0]?.id ?? 'empty'}`,
  items: args.building.items,
  stepCount: args.building.items.reduce((total, item) => total + stepsIn(item), 0),
  running: args.building.running,
  elapsed: elapsedOf({ building: args.building, now: args.now }),
  startedAt: args.building.startedAt,
  endedAt: args.building.endedAt,
})

export function rowsOf(args: {
  entries: readonly TranscriptEntry[]
  working: boolean
  now: number
  spawns?: readonly SpawnItem[] | undefined
  atOf?: (id: string) => string | undefined
}): ThreadRow[] {
  const atOfEvent = args.atOf ?? (() => undefined)
  const atOf = (key: string) => atOfEvent(eventIdOfEntryKey(key))
  const rows: ThreadRow[] = []
  const pool = new Map((args.spawns ?? []).map((spawn) => [spawn.agentId, spawn]))
  const claimed: SpawnItem[] = []
  let building: Building | null = null

  const flush = () => {
    if (building === null) return
    if (building.items.length > 0) rows.push(workRowOf({ building, now: args.now }))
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
      startedAt: undefined,
      endedAt: undefined,
      durationMs: undefined,
      running: false,
    }
    return building
  }

  for (const entry of args.entries) {
    const agentMessage = agentMessageOf(entry)
    if (agentMessage !== null) {
      flush()
      rows.push({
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
    switch (entry.kind) {
      case EEntryKind.OperatorSaid:
        flush()
        if (entry.text.trim().length === 0 && entry.attachments.length === 0) continue
        rows.push({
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
        rows.push({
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
        rows.push({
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
        const calls: ToolCall[] = []
        for (const call of entry.run.calls) {
          const spawn = claimSpawn({ call, pool })
          if (spawn === undefined) calls.push(call)
          else claimed.push(spawn)
        }
        if (entry.run.calls.length === 0 || calls.length > 0) {
          const work = open()
          work.items.push({
            kind: EEntryKind.ToolsRan,
            id: entry.key,
            run: { ...entry.run, calls },
            streaming: entry.streaming,
          })
          work.startedAt ??= latestStamp(calls.map((call) => call.at))
          work.endedAt = latestStamp([work.endedAt, ...calls.map((call) => call.settledAt)])
          if (entry.streaming) work.running = true
        }
        const images = picturesIn(entry.run)
        if (images.length === 0) continue
        flush()
        rows.push({ kind: ERowKind.Images, id: `images:${entry.key}`, images })
        continue
      }
      case EEntryKind.TurnEnded:
        endTurn(entry)
        continue
      case EEntryKind.SignIn:
        flush()
        rows.push({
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
        rows.push({
          kind: ERowKind.Rotation,
          id: entry.key,
          at: atOf(entry.key),
          text: entry.text,
          handoff: entry.handoff,
          ...(entry.instructions === undefined ? {} : { instructions: entry.instructions }),
        })
        continue
      default: {
        const fields = noticeFieldsOf({ entry, now: args.now })
        const { attachments } = reportAttachmentsOf(entry)
        if (fields === null) continue
        if (isBlank(fields) && attachments === undefined) continue
        flush()
        rows.push(noticeOf({ id: entry.key, at: atOf(entry.key), ...fields, attachments }))
        continue
      }
    }
  }

  flush()
  const spawns = [...claimed, ...pool.values()].map(
    (spawn): SpawnRow => ({ kind: ERowKind.Spawn, ...spawn }),
  )
  return withInserted({
    items: rows.map((row) => ({ row, at: sortKeyOf(row) })),
    inserted: spawns.map((row) => ({ row, at: row.at })),
  }).map((entry) => entry.row)
}

export const startedAtOf = (row: WorkRow): number | undefined => stampOf(row.startedAt)

export type { ToolRun }
