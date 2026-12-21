import {
  EDiffLine,
  parseUnifiedDiff as parseCoreUnifiedDiff,
  type DiffFile,
  type DiffHunk,
  type DiffLine,
} from '@dltech/atlas-core'

export enum EUnifiedDiffLine {
  Context = 'context',
  Added = 'added',
  Removed = 'removed',
}

export type UnifiedDiffLineKind = `${EUnifiedDiffLine}`

export type UnifiedDiffLine = {
  kind: UnifiedDiffLineKind
  text: string
  oldLine?: number | undefined
  newLine?: number | undefined
}

export type UnifiedDiffHunk = {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  lines: readonly UnifiedDiffLine[]
}

const KIND: Record<EDiffLine, EUnifiedDiffLine> = {
  [EDiffLine.Context]: EUnifiedDiffLine.Context,
  [EDiffLine.Added]: EUnifiedDiffLine.Added,
  [EDiffLine.Removed]: EUnifiedDiffLine.Removed,
  [EDiffLine.Elision]: EUnifiedDiffLine.Context,
}

const lineOf = (line: DiffLine): UnifiedDiffLine => {
  const kind = line.kind === EDiffLine.Elision ? EUnifiedDiffLine.Context : KIND[line.kind]
  return {
    kind,
    text: line.text,
    ...(line.oldNumber === null ? {} : { oldLine: line.oldNumber }),
    ...(line.newNumber === null ? {} : { newLine: line.newNumber }),
  }
}

const linesOf = (file: DiffFile, hunkIndex: number): readonly UnifiedDiffLine[] =>
  (file.hunks[hunkIndex]?.lines ?? []).flatMap((line) => {
    if (line.kind === EDiffLine.Elision) return []
    if (line.overflow === true) return []
    return [lineOf(line)]
  })

const counted = (hunk: DiffHunk, side: 'old' | 'new'): number => {
  const declared = side === 'old' ? hunk.oldLines : hunk.newLines
  if (declared !== undefined) return declared
  const skipped = side === 'old' ? EDiffLine.Added : EDiffLine.Removed
  return hunk.lines.filter((line) => line.kind !== skipped).length
}

/** A side the header declares empty starts one line later than the header says. */
const startOf = (start: number, lines: number): number => (lines === 0 ? start + 1 : start)

export const parseUnifiedDiff = (diff: string): readonly UnifiedDiffHunk[] =>
  parseCoreUnifiedDiff(diff, { headerless: true }).flatMap((file) =>
    file.hunks.map((hunk, index) => {
      const lines = linesOf(file, index)
      const oldLines = counted(hunk, 'old')
      const newLines = counted(hunk, 'new')
      return {
        oldStart: startOf(hunk.oldStart, oldLines),
        oldLines,
        newStart: startOf(hunk.newStart, newLines),
        newLines,
        lines,
      }
    }),
  )
