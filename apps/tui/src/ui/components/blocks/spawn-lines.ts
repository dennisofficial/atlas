import { countedNoun } from '@dltech/atlas-core'
import {
  ESpawnDetailTone,
  ESpawnTone,
  formatElapsed,
  spawnDetailOf,
  spawnElapsedOf,
  spawnGroupSummaryOf,
  spawnModelOf,
  spawnToneOf,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import { glyph, theme } from '../../theme'
import { justifySpans } from '../sidebar/cells'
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

export const spawnMarkOf = (item: SpawnItem): { text: string; fg: string } =>
  TONE_MARK[spawnToneOf(item.status)]

export const spawnTitleInkOf = (item: SpawnItem): string => TONE_TITLE[spawnToneOf(item.status)]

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

export function spawnLeftSpansOf(item: SpawnItem): Span[] {
  const model = spawnModelOf(item)
  return [
    { text: item.intent, fg: spawnTitleInkOf(item) },
    ...(model === null ? [] : [{ text: GAP }, { text: model.label, fg: theme.dim }]),
    { text: ` ${item.agentType}`, fg: theme.meta },
  ]
}

export function spawnRightSpansOf(args: { item: SpawnItem; now: number }): Span[] {
  const files = spawnFilesSpansOf(args.item)
  const elapsed: Span = {
    text: spawnElapsedOf({ item: args.item, now: args.now }),
    fg: theme.meta,
  }
  return files.length === 0 ? [elapsed] : [elapsed, { text: GAP }, ...files]
}

export function spawnDetailSpanOf(item: SpawnItem): Span | null {
  const detail = spawnDetailOf(item)
  if (detail === null) return null
  return {
    text: detail.text,
    fg: detail.tone === ESpawnDetailTone.Error ? theme.error : theme.meta,
  }
}

export type SpawnRowLine = { head: Span[]; tail: Span[]; detail: Span | null }

export function spawnRowLineOf(args: { item: SpawnItem; now: number }): SpawnRowLine {
  return {
    head: spawnLeftSpansOf(args.item),
    tail: spawnRightSpansOf({ item: args.item, now: args.now }),
    detail: spawnDetailSpanOf(args.item),
  }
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

export function spawnRowHeadSpansOf(args: { item: SpawnItem; now: number; cells: number }): {
  line: Span[]
  detail: Span | null
} {
  const { head, tail, detail } = spawnRowLineOf(args)
  return {
    line: justifySpans({ left: head, right: tail, cells: args.cells }),
    detail,
  }
}

const STATUS_GAP = '  '

export function spawnGroupHeadSpansOf(args: {
  items: readonly SpawnItem[]
  now: number
  cells: number
  expanded: boolean
}): Span[] {
  const summary = spawnGroupSummaryOf({ items: args.items, now: args.now })
  const left: Span[] = [{ text: summary.title, fg: theme.bright }]
  if (summary.counts !== '')
    left.push({ text: STATUS_GAP }, { text: summary.counts, fg: theme.meta })
  const right: Span[] = [
    { text: formatElapsed(summary.spanMs), fg: theme.meta },
    { text: ' ' },
    { text: args.expanded ? '▾' : '▸', fg: theme.hint },
  ]
  return justifySpans({ left, right, cells: args.cells })
}
