import { parsePatch } from 'diff'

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

const NO_NEWLINE = '\\'

const lineOf = (args: {
  raw: string
  oldLine: number
  newLine: number
}):
  | { line: UnifiedDiffLine; oldLine: number; newLine: number }
  | { line: undefined; oldLine: number; newLine: number } => {
  const marker = args.raw.charAt(0)
  const text = args.raw.slice(1)
  if (marker === '+' && args.raw.length > 0)
    return {
      line: { kind: EUnifiedDiffLine.Added, text, newLine: args.newLine },
      oldLine: args.oldLine,
      newLine: args.newLine + 1,
    }
  if (marker === '-' && args.raw.length > 0)
    return {
      line: { kind: EUnifiedDiffLine.Removed, text, oldLine: args.oldLine },
      oldLine: args.oldLine + 1,
      newLine: args.newLine,
    }
  if (marker === NO_NEWLINE)
    return { line: undefined, oldLine: args.oldLine, newLine: args.newLine }
  if (args.raw.length === 0)
    return { line: undefined, oldLine: args.oldLine, newLine: args.newLine }
  return {
    line: { kind: EUnifiedDiffLine.Context, text, oldLine: args.oldLine, newLine: args.newLine },
    oldLine: args.oldLine + 1,
    newLine: args.newLine + 1,
  }
}

const linesOf = (hunk: { oldStart: number; newStart: number; lines: readonly string[] }) => {
  const lines: UnifiedDiffLine[] = []
  let oldLine = hunk.oldStart
  let newLine = hunk.newStart
  for (const raw of hunk.lines) {
    const next = lineOf({ raw, oldLine, newLine })
    if (next.line !== undefined) lines.push(next.line)
    oldLine = next.oldLine
    newLine = next.newLine
  }
  return lines
}

export const parseUnifiedDiff = (diff: string): readonly UnifiedDiffHunk[] =>
  parsePatch(diff).flatMap((patch) =>
    patch.hunks.map((hunk) => ({
      oldStart: hunk.oldStart,
      oldLines: hunk.oldLines,
      newStart: hunk.newStart,
      newLines: hunk.newLines,
      lines: linesOf({ ...hunk, lines: hunk.lines }),
    })),
  )
