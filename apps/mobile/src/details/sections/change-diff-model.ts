import { EContextFileKind, contextMediaKindOf } from '@dltech/atlas-core'
import type { ChangedFile } from '@dltech/atlas-protocol'
import { byteSizeLabel, type ChangeDiffLine, EChangeDiffLine } from '@dltech/atlas-session-details'

export const DIFF_ROW_CAP = 400

export type TChangeDiffRow = { key: string; kind: EChangeDiffLine; text: string }

export type TChangeDiffRows = {
  rows: readonly TChangeDiffRow[]
  total: number
  hidden: number
}

export enum EChangePageKind {
  Diff = 'diff',
  Image = 'image',
  Binary = 'binary',
  Empty = 'empty',
}

const numberWidthOf = (lines: readonly ChangeDiffLine[]): number => {
  let highest = 0
  for (const line of lines) {
    highest = Math.max(highest, line.oldNumber ?? 0, line.newNumber ?? 0)
  }
  return Math.max(1, String(highest).length)
}

const gutterOf = (args: { value: number | undefined; width: number }): string =>
  args.value === undefined ? ' '.repeat(args.width) : String(args.value).padStart(args.width, ' ')

const signOf = (kind: EChangeDiffLine): string =>
  kind === EChangeDiffLine.Add ? '+' : kind === EChangeDiffLine.Remove ? '-' : ' '

const rowOf = (args: { line: ChangeDiffLine; width: number; index: number }): TChangeDiffRow => {
  if (args.line.kind === EChangeDiffLine.Gap) {
    return { key: `row-${args.index}`, kind: args.line.kind, text: args.line.text }
  }
  const oldNumber = gutterOf({ value: args.line.oldNumber, width: args.width })
  const newNumber = gutterOf({ value: args.line.newNumber, width: args.width })
  return {
    key: `row-${args.index}`,
    kind: args.line.kind,
    text: `${oldNumber} ${newNumber} ${signOf(args.line.kind)} ${args.line.text}`,
  }
}

export const changeDiffRowsOf = (args: {
  lines: readonly ChangeDiffLine[]
  cap?: number
}): TChangeDiffRows => {
  const cap = args.cap ?? DIFF_ROW_CAP
  const width = numberWidthOf(args.lines)
  const rows = args.lines.slice(0, cap).map((line, index) => rowOf({ line, width, index }))
  return { rows, total: args.lines.length, hidden: args.lines.length - rows.length }
}

export const changeRowsToggleLabelOf = (args: { expanded: boolean; total: number }): string =>
  args.expanded ? 'Show fewer lines' : `Show all ${args.total} lines`

export const changePageKindOf = (file: ChangedFile): EChangePageKind => {
  const media = contextMediaKindOf(file.path)
  if (media === EContextFileKind.Image) return EChangePageKind.Image
  if (media !== null || file.binary) return EChangePageKind.Binary
  if (file.baseHash === null && file.currentHash === null) return EChangePageKind.Empty
  return EChangePageKind.Diff
}

export const changeBinaryTextOf = (file: ChangedFile): string =>
  file.size === null ? 'Binary file' : `Binary file — ${byteSizeLabel(file.size)}`

export const renameNoteOf = (file: ChangedFile): string | undefined =>
  file.oldPath === null || file.oldPath === file.path ? undefined : `renamed from ${file.oldPath}`

export const servedSidesMatch = (args: {
  file: ChangedFile
  baseHash: string | null
  currentHash: string | null
}): boolean => args.file.baseHash === args.baseHash && args.file.currentHash === args.currentHash
