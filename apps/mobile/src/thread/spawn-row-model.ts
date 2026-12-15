import type { FilesChanged } from '@dltech/atlas-core'
import {
  cardSummaryOf,
  ESpawnTone,
  formatElapsed,
  SPAWN_TILE_CAP,
  spawnDetailOf,
  spawnElapsedOf,
  spawnModelOf,
  spawnToneOf,
  type SpawnDetail,
  type SpawnItem,
  type SpawnModel,
} from '@dltech/atlas-client/transcript'
import { brandOfModel, type EBrand } from '@dltech/atlas-ui/brand'

import { ECardMemberKind, EShellTone, type CardMember } from '@dltech/atlas-client/transcript'

import { ERowKind, type CardRow, type ShellRow, type SpawnRow } from './row-types'

export enum ESpawnGlyph {
  Running = 'running',
  Done = 'done',
  Stopped = 'stopped',
  Failed = 'failed',
}

export type SpawnRowModel = {
  glyph: ESpawnGlyph
  title: string
  agentType: string
  model: SpawnModel | null
  elapsed: string
  files: FilesChanged | undefined
  detail: SpawnDetail | null
}

const glyphOf = (tone: ESpawnTone): ESpawnGlyph => {
  if (tone === ESpawnTone.Done) return ESpawnGlyph.Done
  if (tone === ESpawnTone.Stopped) return ESpawnGlyph.Stopped
  if (tone === ESpawnTone.Failed) return ESpawnGlyph.Failed
  return ESpawnGlyph.Running
}

const NARROW_WIDTH = 512
const VERY_NARROW_WIDTH = 384

export type SpawnRowLayout = {
  agentType: boolean
  modelLabel: boolean
  files: boolean
}

export function spawnRowLayoutOf({ width }: { width: number }): SpawnRowLayout {
  const narrow = width < NARROW_WIDTH
  const veryNarrow = width < VERY_NARROW_WIDTH
  return {
    agentType: !narrow,
    modelLabel: !narrow,
    files: !veryNarrow,
  }
}
export function spawnRowModelOf({ item, now }: { item: SpawnItem; now: number }): SpawnRowModel {
  const tone = spawnToneOf(item.status)
  const running = tone === ESpawnTone.Running
  const intent = item.intent.trim()
  return {
    glyph: glyphOf(tone),
    title: intent.length === 0 ? item.agentType : intent,
    agentType: item.agentType,
    model: spawnModelOf(item),
    elapsed: spawnElapsedOf({ item, now }),
    files: running ? undefined : item.files,
    detail: spawnDetailOf(item),
  }
}

export type SpawnTile = {
  key: string
  brand: EBrand | undefined
  letter: string
  live: boolean
}

export type SpawnGroupModel = {
  title: string
  counts: string
  span: string
  running: boolean
  failed: boolean
  tiles: readonly SpawnTile[]
  more: number
}

const tileOf = (item: SpawnItem): SpawnTile => {
  const model = spawnModelOf(item)
  const source = model === null ? item.agentType : model.label
  return {
    key: item.agentId.length === 0 ? item.id : item.agentId,
    brand: model === null ? undefined : brandOfModel(model),
    letter: source.trim().charAt(0).toUpperCase(),
    live: spawnToneOf(item.status) === ESpawnTone.Running,
  }
}

const SHELL_TONE: Record<ShellRow['tone'], EShellTone> = {
  running: EShellTone.Running,
  done: EShellTone.Done,
  failed: EShellTone.Failed,
}

const cardMemberOf = (row: CardRow): CardMember =>
  row.kind === ERowKind.Shell
    ? {
        kind: ECardMemberKind.Shell,
        item: {
          id: row.id,
          command: row.command,
          tone: SHELL_TONE[row.tone],
          description: row.description,
          at: row.at,
          endedAt: row.endedAt,
        },
      }
    : { kind: ECardMemberKind.Agent, item: row }

export function spawnGroupModelOf({
  members,
  now,
}: {
  members: readonly CardRow[]
  now: number
}): SpawnGroupModel {
  const summary = cardSummaryOf({ members: members.map(cardMemberOf), now })
  const agents = members.filter((member): member is SpawnRow => member.kind === ERowKind.Spawn)
  const shown = agents.slice(0, SPAWN_TILE_CAP)
  return {
    title: summary.title,
    counts: summary.counts,
    span: formatElapsed(summary.spanMs),
    running: summary.running,
    failed: summary.failed,
    tiles: shown.map(tileOf),
    more: agents.length - shown.length,
  }
}

export type SpawnGroupHeaderLayout = {
  counts: boolean
}

export function spawnGroupHeaderLayoutOf(_args: { width: number }): SpawnGroupHeaderLayout {
  return { counts: true }
}
