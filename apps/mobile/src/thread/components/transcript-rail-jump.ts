import { type RailPromptMark, railJumpKeysOf } from '@dltech/atlas-client/stream'

import type { ThreadRow } from '../row-types'

export enum ERailJumpStep {
  Scroll = 'scroll',
  Reveal = 'reveal',
}

export type RailJumpPlan = { keys: readonly string[]; release?: RailPromptMark }

export type RailJumpStep =
  | { kind: ERailJumpStep.Scroll; index: number }
  | { kind: ERailJumpStep.Reveal; revealKey: string }

export const railJumpPlanOf = (args: {
  marks: readonly RailPromptMark[]
  key: string
}): RailJumpPlan => {
  const keys = railJumpKeysOf({ marks: args.marks, key: args.key })
  const ordered = keys.length === 0 ? [args.key] : keys
  const mark = args.marks.find((candidate) => candidate.key === args.key)
  return mark === undefined || mark.loaded ? { keys: ordered } : { keys: ordered, release: mark }
}

export const railJumpStepOf = (args: {
  keys: readonly string[]
  rows: readonly ThreadRow[]
  allRows: readonly ThreadRow[]
}): RailJumpStep | null => {
  const index = args.keys
    .map((key) => args.rows.findIndex((row) => row.id === key))
    .find((candidate) => candidate >= 0)
  if (index !== undefined) return { kind: ERailJumpStep.Scroll, index }
  const revealKey = args.keys.find((key) => args.allRows.some((row) => row.id === key))
  return revealKey === undefined ? null : { kind: ERailJumpStep.Reveal, revealKey }
}
