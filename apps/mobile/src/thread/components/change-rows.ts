import {
  callKindOf,
  ECallKind,
  ECallState,
  editBodyOf,
  type EditBody,
  type ToolCall,
} from '@dltech/atlas-client/transcript'
import { capHunks, EDiffLine, type DiffHunk, type DiffLine } from '@dltech/atlas-core'

export const DIFF_ROW_CAP = 200

export type ChangeRow = { kind: EDiffLine; text: string }

export type ChangeRows = { rows: readonly ChangeRow[]; total: number; hidden: number }

const signOf = (kind: EDiffLine): string =>
  kind === EDiffLine.Added ? '+' : kind === EDiffLine.Removed ? '-' : ' '

const gutterOf = (value: number | null, width: number): string =>
  value === null ? ' '.repeat(width) : String(value).padStart(width, ' ')

function widthOf(hunks: readonly DiffHunk[]): number {
  let highest = 0
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      highest = Math.max(highest, line.oldNumber ?? 0, line.newNumber ?? 0)
    }
  }
  return Math.max(1, String(highest).length)
}

const elisionText = (line: DiffLine): string => {
  const elided = line.elided ?? 0
  const noun = elided === 1 ? 'line' : 'lines'
  return line.overflow === true ? `… ${elided} more ${noun}` : `… ${elided} unchanged ${noun}`
}

const sourceLineCount = (hunks: readonly DiffHunk[]): number =>
  hunks.reduce((sum, hunk) => sum + hunk.lines.filter((line) => line.overflow !== true).length, 0)

function rowOf(args: { line: DiffLine; width: number }): ChangeRow {
  if (args.line.kind === EDiffLine.Elision) {
    return { kind: args.line.kind, text: elisionText(args.line) }
  }
  const oldNumber = gutterOf(args.line.oldNumber, args.width)
  const newNumber = gutterOf(args.line.newNumber, args.width)
  const sign = signOf(args.line.kind)
  return { kind: args.line.kind, text: `${oldNumber} ${newNumber} ${sign} ${args.line.text}` }
}

export function changeRowsOf(args: { hunks: readonly DiffHunk[]; cap?: number }): ChangeRows {
  const total = args.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0)
  const hunks = args.cap === undefined ? args.hunks : capHunks({ hunks: args.hunks, cap: args.cap })
  const hidden = total - sourceLineCount(hunks)
  const width = widthOf(args.hunks)

  return {
    rows: hunks.flatMap((hunk) => hunk.lines.map((line) => rowOf({ line, width }))),
    total,
    hidden,
  }
}

export const changeOf = (call: ToolCall): EditBody | undefined => {
  if (callKindOf(call.name) !== ECallKind.Edit) return undefined
  if (call.state === ECallState.Failed || call.state === ECallState.Denied) return undefined
  return editBodyOf(call)
}
