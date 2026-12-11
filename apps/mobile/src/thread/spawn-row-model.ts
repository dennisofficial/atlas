import type { FilesChanged } from '@dltech/atlas-core'
import {
  ESpawnTone,
  formatElapsed,
  SPAWN_TILE_CAP,
  spawnDetailOf,
  spawnElapsedOf,
  spawnGroupSummaryOf,
  spawnModelOf,
  spawnToneOf,
  type SpawnDetail,
  type SpawnItem,
  type SpawnModel,
} from '@dltech/atlas-client/transcript'
import { brandOfProvider, type EBrand } from '@dltech/atlas-ui/brand'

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
  tiles: readonly SpawnTile[]
  more: number
}

const tileOf = (item: SpawnItem): SpawnTile => {
  const model = spawnModelOf(item)
  const source = model === null ? item.agentType : model.label
  return {
    key: item.agentId.length === 0 ? item.id : item.agentId,
    brand: model === null ? undefined : brandOfProvider(model.providerId),
    letter: source.trim().charAt(0).toUpperCase(),
    live: spawnToneOf(item.status) === ESpawnTone.Running,
  }
}

export function spawnGroupModelOf({
  items,
  now,
}: {
  items: readonly SpawnItem[]
  now: number
}): SpawnGroupModel {
  const summary = spawnGroupSummaryOf({ items, now })
  const shown = items.slice(0, SPAWN_TILE_CAP)
  return {
    title: summary.title,
    counts: summary.counts,
    span: formatElapsed(summary.spanMs),
    running: summary.running,
    tiles: shown.map(tileOf),
    more: items.length - shown.length,
  }
}

const WIDE_HEADER_WIDTH = 560

export type SpawnGroupHeaderLayout = {
  counts: boolean
}

export function spawnGroupHeaderLayoutOf({ width }: { width: number }): SpawnGroupHeaderLayout {
  return { counts: width >= WIDE_HEADER_WIDTH }
}
