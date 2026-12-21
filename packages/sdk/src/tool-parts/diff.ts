import {
  EDiffLine,
  parseUnifiedDiff as parseCoreUnifiedDiff,
  type DiffFile,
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

export const parseUnifiedDiff = (diff: string): readonly UnifiedDiffHunk[] =>
  parseCoreUnifiedDiff(diff).flatMap((file) =>
    file.hunks.map((hunk, index) => {
      const lines = linesOf(file, index)
      return {
        oldStart: hunk.oldStart === 0 ? 1 : hunk.oldStart,
        oldLines: lines.filter((line) => line.kind !== EUnifiedDiffLine.Added).length,
        newStart: hunk.newStart,
        newLines: lines.filter((line) => line.kind !== EUnifiedDiffLine.Removed).length,
        lines,
      }
    }),
  )
