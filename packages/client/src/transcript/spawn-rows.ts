import { countedNoun, EAgentStatus, parseRef } from '@dltech/atlas-core'

import type { SpawnItem } from './spawns'

export enum ESpawnTone {
  Running = 'running',
  Done = 'done',
  Stopped = 'stopped',
  Failed = 'failed',
}

export function spawnToneOf(status: EAgentStatus): ESpawnTone {
  if (status === EAgentStatus.Finished) return ESpawnTone.Done
  if (status === EAgentStatus.Stopped) return ESpawnTone.Stopped
  if (status === EAgentStatus.Failed) return ESpawnTone.Failed
  return ESpawnTone.Running
}

export type SpawnModel = { providerId: string; modelId: string; label: string }

const ANTHROPIC_LABEL_PREFIX = 'Claude '

const shortLabelOf = (label: string): string =>
  label.startsWith(ANTHROPIC_LABEL_PREFIX) ? label.slice(ANTHROPIC_LABEL_PREFIX.length) : label

export function spawnModelOf(item: SpawnItem): SpawnModel | null {
  if (item.model === undefined) return null
  const ref = parseRef(item.model.ref)
  if (ref === undefined) return null
  return { providerId: ref.providerId, modelId: ref.modelId, label: shortLabelOf(item.model.label) }
}

export enum ESpawnDetailTone {
  Muted = 'muted',
  Error = 'error',
}

export type SpawnDetail = { text: string; tone: ESpawnDetailTone; live: boolean }

const HORIZONTAL_RULE = /^(?:[-*_]\s*){3,}$/
const CODE_FENCE = /^(?:`{3,}|~{3,})/
const BLOCK_MARKER = /^(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/
const IMAGE = /!\[([^\]]*)\]\([^)]*\)/g
const LINK = /\[([^\]]*)\]\([^)]*\)/g
const INLINE_CODE = /`+([^`]*)`+/g

const stripEmphasis = (text: string): string =>
  text
    .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<![\w])__(.+?)__(?![\w])/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/(?<![\w])_(.+?)_(?![\w])/g, '$1')

function plainTextOf(line: string): string {
  if (HORIZONTAL_RULE.test(line) || CODE_FENCE.test(line)) return ''
  const withoutBlock = line.replace(BLOCK_MARKER, '')
  const withoutMedia = withoutBlock.replace(IMAGE, '$1').replace(LINK, '$1')
  const withoutCode = withoutMedia.replace(INLINE_CODE, '$1')
  return stripEmphasis(withoutCode).trim()
}

function firstLineOf(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  for (const line of text.split(/\r?\n/)) {
    const plain = plainTextOf(line.trim())
    if (plain !== '') return plain
  }
  return undefined
}

const detailOf = (args: {
  text: string | undefined
  tone: ESpawnDetailTone
  live: boolean
}): SpawnDetail | null => {
  const text = firstLineOf(args.text)
  return text === undefined ? null : { text, tone: args.tone, live: args.live }
}

export function spawnDetailOf(item: SpawnItem): SpawnDetail | null {
  const tone = spawnToneOf(item.status)
  if (tone === ESpawnTone.Running) {
    return detailOf({
      text: item.result ?? item.brief,
      tone: ESpawnDetailTone.Muted,
      live: true,
    })
  }
  if (tone === ESpawnTone.Failed) {
    return detailOf({ text: item.errorText, tone: ESpawnDetailTone.Error, live: false })
  }
  return detailOf({ text: item.result, tone: ESpawnDetailTone.Muted, live: false })
}

export enum ESpawnRunKind {
  Row = 'row',
  Group = 'group',
}

export type SpawnRun<TRow> =
  | { kind: ESpawnRunKind.Row; row: TRow }
  | { kind: ESpawnRunKind.Group; rows: TRow[] }

export const sameSpawnGroup = (args: {
  left: string | undefined
  right: string | undefined
}): boolean => args.left !== undefined && args.left === args.right

export function spawnRunsOf<TRow>(args: {
  rows: readonly TRow[]
  isSpawn: (row: TRow) => boolean
  groupOf?: (row: TRow) => string | undefined
}): SpawnRun<TRow>[] {
  const groupOf = args.groupOf
  const joins = (first: TRow | undefined, next: TRow): boolean => {
    if (first === undefined) return false
    if (groupOf === undefined) return true
    return sameSpawnGroup({ left: groupOf(first), right: groupOf(next) })
  }
  const runs: SpawnRun<TRow>[] = []
  let index = 0
  while (index < args.rows.length) {
    const row = args.rows[index]
    if (row === undefined) break
    if (!args.isSpawn(row)) {
      runs.push({ kind: ESpawnRunKind.Row, row })
      index += 1
      continue
    }
    const group: TRow[] = [row]
    let next = index + 1
    while (next < args.rows.length) {
      const candidate = args.rows[next]
      if (candidate === undefined || !args.isSpawn(candidate)) break
      if (!joins(group[0], candidate)) break
      group.push(candidate)
      next += 1
    }
    runs.push({ kind: ESpawnRunKind.Group, rows: group })
    index = next
  }
  return runs
}

export type SpawnGroupSummary = {
  title: string
  counts: string
  spanMs: number
  running: boolean
  failed: boolean
}

const TONE_WORD: Record<ESpawnTone, string> = {
  [ESpawnTone.Running]: 'running',
  [ESpawnTone.Done]: 'done',
  [ESpawnTone.Stopped]: 'stopped',
  [ESpawnTone.Failed]: 'failed',
}

const TONE_ORDER = [ESpawnTone.Running, ESpawnTone.Done, ESpawnTone.Stopped, ESpawnTone.Failed]

const timeOf = (at: string | undefined): number | undefined => {
  const time = at === undefined ? Number.NaN : Date.parse(at)
  return Number.isNaN(time) ? undefined : time
}

export function spawnCountsOf(tones: readonly ESpawnTone[]): string {
  const parts: string[] = []
  for (const tone of TONE_ORDER) {
    const count = tones.filter((each) => each === tone).length
    if (count > 0) parts.push(`${count} ${TONE_WORD[tone]}`)
  }
  return parts.join(', ')
}

function groupSpanMsOf(args: { items: readonly SpawnItem[]; now: number }): number {
  const starts = args.items.map((item) => timeOf(item.at)).filter((time) => time !== undefined)
  if (starts.length === 0) return 0
  const start = Math.min(...starts)
  const running = args.items.some((item) => spawnToneOf(item.status) === ESpawnTone.Running)
  if (running) return Math.max(0, args.now - start)
  const ends = args.items.map((item) => timeOf(item.endedAt)).filter((time) => time !== undefined)
  if (ends.length === 0) return 0
  return Math.max(0, Math.max(...ends) - start)
}

const intentOf = (item: SpawnItem): string => {
  const intent = item.intent.trim()
  return intent.length === 0 ? item.agentType : intent
}

const groupTitleOf = (items: readonly SpawnItem[]): string => {
  const only = items.length === 1 ? items[0] : undefined
  return only === undefined
    ? countedNoun({ count: items.length, noun: 'sub-agent' })
    : intentOf(only)
}

export function spawnGroupSummaryOf(args: {
  items: readonly SpawnItem[]
  now: number
}): SpawnGroupSummary {
  const tones = args.items.map((item) => spawnToneOf(item.status))
  const running = tones.some((tone) => tone === ESpawnTone.Running)
  return {
    title: groupTitleOf(args.items),
    counts: spawnCountsOf(tones),
    spanMs: groupSpanMsOf(args),
    running,
    failed: !running && tones.some((tone) => tone === ESpawnTone.Failed),
  }
}
