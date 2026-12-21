import { cloudMeasureOf, cloudSentenceOf, cloudTextOf } from '../format/cloud'
import { formatElapsed } from '../format-elapsed'
import type { ToolView } from '../view/types'

export type ToolFormatter = {
  /** The row's own sentence: `Read src/x.ts`, `Typecheck clean`. */
  title: (view: ToolView) => string
  /** The bare label: `src/x.ts`, `Pushed to origin/main`. */
  target: (view: ToolView) => string
  /** The right-hand measure: `42 l`, `+3 −1`, `green`. */
  stats: (view: ToolView) => string
  /** The call's state as one word. */
  state: (view: ToolView) => string
  /** The measure across a group of calls: `, 42 lines`. */
  measure: (views: readonly ToolView[]) => string
  /** The sentence across a group of calls: `Read 3 files, ran 2 commands`. */
  sentence: (views: readonly ToolView[]) => string
  /** A group's one-line label for a screen reader: `3 tool calls`. */
  group: (views: readonly ToolView[]) => string
  elapsed: (ms: number) => string
}

const STATE_TEXT: Record<string, string> = {
  'awaiting-approval': 'Waiting',
  denied: 'Denied',
  failed: 'Failed',
  ok: 'Done',
  pending: 'Running',
}

export const cloudFormatter: ToolFormatter = {
  title: (view) => cloudTextOf(view).alone ?? cloudTextOf(view).line,
  target: (view) => cloudTextOf(view).line,
  stats: (view) => cloudTextOf(view).note,
  state: (view) => STATE_TEXT[view.state] ?? view.state,
  measure: (views) => cloudMeasureOf(views),
  sentence: (views) => cloudSentenceOf(views),
  group: (views) => `${views.length} tool calls`,
  elapsed: (ms) => formatElapsed(ms),
}

/** Approve and deny labels, kept apart so a consumer can translate them. */
export const DECISION_TEXT = { approve: 'Approve', deny: 'Deny' } as const

export const DEFAULT_FORMATTER: ToolFormatter = cloudFormatter
