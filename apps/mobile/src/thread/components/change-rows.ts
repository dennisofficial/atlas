import {
  callKindOf,
  ECallKind,
  ECallState,
  editBodyOf,
  targetOf,
  type EditBody,
  type ToolCall,
} from '@dltech/atlas-client/transcript'
import { capHunks, EDiffLine, type DiffHunk, type DiffLine } from '@dltech/atlas-core'
import type { DiffSideKind, DiffSideLine } from '@dltech/atlas-ui/lib/diff-sides'
import { ETextRole, space, typeScale } from '@dltech/atlas-ui/tokens'

export const DIFF_ROW_CAP = 200

export const MINUS = '−'

export const GUTTER_INSET = space(1.5)

const MIN_GUTTER_DIGITS = 3

const JETBRAINS_MONO_ADVANCE_EM = 0.6

export type ChangeRow = {
  kind: EDiffLine
  number: string
  sign: string
  text: string
}

export type ChangeRows = { rows: readonly ChangeRow[]; total: number; hidden: number }

const SIDE_KIND: Record<EDiffLine, DiffSideKind> = {
  [EDiffLine.Context]: 'context',
  [EDiffLine.Added]: 'add',
  [EDiffLine.Removed]: 'remove',
  [EDiffLine.Elision]: 'gap',
}

const signOf = (kind: EDiffLine): string =>
  kind === EDiffLine.Added ? '+' : kind === EDiffLine.Removed ? MINUS : ' '

const elisionText = (line: DiffLine): string => {
  const elided = line.elided ?? 0
  const noun = elided === 1 ? 'line' : 'lines'
  return line.overflow === true ? `${elided} more ${noun}` : `${elided} unchanged ${noun}`
}

const sourceLineCount = (hunks: readonly DiffHunk[]): number =>
  hunks.reduce((sum, hunk) => sum + hunk.lines.filter((line) => line.overflow !== true).length, 0)

const rowOf = (line: DiffLine): ChangeRow => {
  if (line.kind === EDiffLine.Elision) {
    return { kind: line.kind, number: '⋯', sign: ' ', text: elisionText(line) }
  }
  const number = line.newNumber ?? line.oldNumber
  return {
    kind: line.kind,
    number: number === null ? '' : String(number),
    sign: signOf(line.kind),
    text: line.text,
  }
}

export const sideLinesOf = (rows: readonly ChangeRow[]): DiffSideLine[] =>
  rows.map((row) => ({ kind: SIDE_KIND[row.kind], text: row.text }))

export const gutterWidthOf = (rows: readonly ChangeRow[]): number => {
  const digits = rows.reduce(
    (widest, row) => Math.max(widest, row.number.length),
    MIN_GUTTER_DIGITS,
  )
  const advance = typeScale[ETextRole.Xs].fontSize * JETBRAINS_MONO_ADVANCE_EM
  return Math.ceil(digits * advance) + GUTTER_INSET * 2
}

export function changeRowsOf(args: { hunks: readonly DiffHunk[]; cap?: number }): ChangeRows {
  const total = args.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0)
  const hunks = args.cap === undefined ? args.hunks : capHunks({ hunks: args.hunks, cap: args.cap })
  const hidden = total - sourceLineCount(hunks)

  return {
    rows: hunks.flatMap((hunk) => hunk.lines.map(rowOf)),
    total,
    hidden,
  }
}

export const pathOf = ({ call, cwd }: { call: ToolCall; cwd: string }): string =>
  targetOf({ call, cwd }) ?? call.name

export const changeOf = (call: ToolCall): EditBody | undefined => {
  if (callKindOf(call.name) !== ECallKind.Edit) return undefined
  if (call.state === ECallState.Failed || call.state === ECallState.Denied) return undefined
  return editBodyOf(call)
}
