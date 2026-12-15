import { countedNoun } from '@dltech/atlas-core'
import {
  cardSummaryOf,
  ESpawnDetailTone,
  ESpawnTone,
  EShellTone,
  formatElapsed,
  spawnDetailOf,
  spawnElapsedOf,
  spawnModelOf,
  spawnRunning,
  spawnToneOf,
  type CardMember,
  type ShellCardItem,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import { glyph, theme } from '../../theme'
import { cellsOf } from '../../hint-layout'
import { clipSpans, spanCells } from '../sidebar/cells'
import type { Span } from '../spans'

const TONE_MARK: Record<ESpawnTone, { text: string; fg: string }> = {
  [ESpawnTone.Running]: { text: glyph.active, fg: theme.court.external },
  [ESpawnTone.Done]: { text: glyph.passed, fg: theme.ok },
  [ESpawnTone.Stopped]: { text: glyph.available, fg: theme.meta },
  [ESpawnTone.Failed]: { text: glyph.failed, fg: theme.error },
}

const TONE_TITLE: Record<ESpawnTone, string> = {
  [ESpawnTone.Running]: theme.bright,
  [ESpawnTone.Done]: theme.body,
  [ESpawnTone.Stopped]: theme.dim,
  [ESpawnTone.Failed]: theme.body,
}

const GAP = '  '

const ELLIPSIS = '…'

const ELLIPSIS_CELL = 1

const SIDE_GAP_CELLS = 2

const MIN_INTENT_CELLS = 1

export const ELAPSED_RESERVE_CELLS = 8

export const spawnMarkOf = (item: SpawnItem): { text: string; fg: string } =>
  TONE_MARK[spawnToneOf(item.status)]

export const spawnTitleInkOf = (item: SpawnItem): string => TONE_TITLE[spawnToneOf(item.status)]

export const reservedElapsedOf = (args: { item: SpawnItem; now: number }): string => {
  const reading = spawnElapsedOf(args)
  return spawnRunning(args.item) ? reading.padEnd(ELAPSED_RESERVE_CELLS) : reading
}

export function spawnFilesSpansOf(item: SpawnItem): Span[] {
  const files = item.files
  if (files === undefined || files.count <= 0) return []
  return [
    { text: countedNoun({ count: files.count, noun: 'file' }), fg: theme.meta },
    { text: GAP },
    { text: `+${files.added}`, fg: theme.ok },
    { text: ' ' },
    { text: `\u2212${files.removed}`, fg: theme.error },
  ]
}

export function spawnRightSpansOf(args: { item: SpawnItem; now: number }): Span[] {
  const files = spawnFilesSpansOf(args.item)
  const elapsed: Span = { text: reservedElapsedOf(args), fg: theme.meta }
  return files.length === 0 ? [elapsed] : [elapsed, { text: GAP }, ...files]
}

export function spawnLeftSpansOf(args: { item: SpawnItem; budget: number }): Span[] {
  const model = spawnModelOf(args.item)
  const type: Span = { text: ` ${args.item.agentType}`, fg: theme.meta }
  const modelCells = model === null ? 0 : GAP.length + cellsOf(model.label)
  const typeCells = cellsOf(type.text)

  const roomOf = (flags: { model: boolean; type: boolean }): number =>
    args.budget - (flags.model ? modelCells : 0) - (flags.type ? typeCells : 0)

  const keepType = roomOf({ model: model !== null, type: true }) >= MIN_INTENT_CELLS
  const keepModel = model !== null && roomOf({ model: true, type: keepType }) >= MIN_INTENT_CELLS
  const room = Math.max(0, roomOf({ model: keepModel, type: keepType }))

  const spans: Span[] = truncateSpansOf({
    spans: [{ text: args.item.intent, fg: spawnTitleInkOf(args.item) }],
    cells: room,
  })
  if (keepModel && model !== null) spans.push({ text: GAP }, { text: model.label, fg: theme.dim })
  if (keepType) spans.push(type)
  return clipSpans({ spans, cells: args.budget })
}

export function spawnDetailSpanOf(item: SpawnItem): Span | null {
  const detail = spawnDetailOf(item)
  if (detail === null) return null
  return {
    text: detail.text,
    fg: detail.tone === ESpawnDetailTone.Error ? theme.error : theme.meta,
  }
}

export type SpawnRowHead = {
  before: Span[]
  elapsed: Span
  after: Span[]
  detail: Span | null
}

export function spawnRowHeadOf(args: {
  item: SpawnItem
  now: number
  cells: number
}): SpawnRowHead {
  const right = spawnRightSpansOf({ item: args.item, now: args.now })
  const elapsed = right[0] ?? { text: '', fg: theme.meta }
  const after = right.slice(1)
  const rightCells = spanCells(right)
  const gap = right.length === 0 ? 0 : SIDE_GAP_CELLS
  const left = spawnLeftSpansOf({
    item: args.item,
    budget: Math.max(0, args.cells - rightCells - gap),
  })
  const pad = Math.max(gap, args.cells - spanCells(left) - rightCells)
  return {
    before: [...left, { text: ' '.repeat(pad) }],
    elapsed,
    after,
    detail: spawnDetailSpanOf(args.item),
  }
}

export function spawnRowHeadSpansOf(args: { item: SpawnItem; now: number; cells: number }): {
  line: Span[]
  detail: Span | null
} {
  const head = spawnRowHeadOf(args)
  return { line: [...head.before, head.elapsed, ...head.after], detail: head.detail }
}

export function truncateSpansOf(args: { spans: readonly Span[]; cells: number }): Span[] {
  let used = 0
  const kept: Span[] = []
  for (const span of args.spans) {
    if (used >= args.cells) break
    const room = args.cells - used
    const chars = [...span.text]
    if (chars.length <= room) {
      kept.push(span)
      used += chars.length
      continue
    }
    if (room <= ELLIPSIS_CELL) {
      kept.push(span.fg === undefined ? { text: ELLIPSIS } : { text: ELLIPSIS, fg: span.fg })
      break
    }
    kept.push({ ...span, text: `${chars.slice(0, room - ELLIPSIS_CELL).join('')}${ELLIPSIS}` })
    break
  }
  return kept
}

const STATUS_GAP = '  '

export type SpawnGroupHead = { before: Span[]; elapsed: Span; after: Span[] }

const stateMarkOf = (summary: { running: boolean; failed: boolean }): Span => {
  if (summary.running) return { text: glyph.active, fg: theme.court.external }
  if (summary.failed) return { text: glyph.failed, fg: theme.error }
  return { text: glyph.passed, fg: theme.ok }
}

export function spawnGroupHeadOf(args: {
  members: readonly CardMember[]
  now: number
  cells: number
  expanded: boolean
}): SpawnGroupHead {
  const summary = cardSummaryOf({ members: args.members, now: args.now })
  const left: Span[] = [
    stateMarkOf(summary),
    { text: ' ' },
    { text: summary.title, fg: theme.bright },
  ]
  if (summary.counts !== '')
    left.push({ text: STATUS_GAP }, { text: summary.counts, fg: theme.meta })

  const reading = formatElapsed(summary.spanMs)
  const elapsed: Span = {
    text: summary.running ? reading.padEnd(ELAPSED_RESERVE_CELLS) : reading,
    fg: theme.meta,
  }
  const after: Span[] = [{ text: ' ' }, { text: args.expanded ? '▾' : '▸', fg: theme.hint }]
  const rightCells = spanCells([elapsed, ...after])
  const clippedLeft = clipSpans({
    spans: left,
    cells: Math.max(0, args.cells - rightCells - SIDE_GAP_CELLS),
  })
  const pad = Math.max(SIDE_GAP_CELLS, args.cells - spanCells(clippedLeft) - rightCells)
  return { before: [...clippedLeft, { text: ' '.repeat(pad) }], elapsed, after }
}

export function spawnGroupHeadSpansOf(args: {
  members: readonly CardMember[]
  now: number
  cells: number
  expanded: boolean
}): Span[] {
  const head = spawnGroupHeadOf(args)
  return [...head.before, head.elapsed, ...head.after]
}

export const shellMarkOf = (shell: ShellCardItem): { text: string; fg: string } => {
  if (shell.tone === EShellTone.Running) return { text: glyph.active, fg: theme.court.external }
  if (shell.tone === EShellTone.Failed) return { text: glyph.failed, fg: theme.error }
  return { text: glyph.passed, fg: theme.ok }
}

export const shellElapsedReadingOf = (args: { shell: ShellCardItem; now: number }): string => {
  const start = args.shell.at === undefined ? Number.NaN : Date.parse(args.shell.at)
  if (Number.isNaN(start)) return formatElapsed(0)
  const running = args.shell.tone === EShellTone.Running
  const end = running ? args.now : Date.parse(args.shell.endedAt ?? '')
  return formatElapsed(Number.isNaN(end) ? 0 : Math.max(0, end - start))
}

export function shellRowHeadSpansOf(args: {
  shell: ShellCardItem
  now: number
  cells: number
}): Span[] {
  const elapsed = shellElapsedReadingOf(args)
  const elapsedCells = cellsOf(elapsed)
  const left = truncateSpansOf({
    spans: [
      shellMarkOf(args.shell),
      { text: ' ' },
      { text: args.shell.command, fg: theme.body },
      { text: GAP },
      { text: glyph.shell, fg: theme.meta },
    ],
    cells: Math.max(0, args.cells - elapsedCells - SIDE_GAP_CELLS),
  })
  const pad = Math.max(SIDE_GAP_CELLS, args.cells - spanCells(left) - elapsedCells)
  return [...left, { text: ' '.repeat(pad) }, { text: elapsed, fg: theme.meta }]
}
