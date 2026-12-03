export type DiffSideKind = 'add' | 'remove' | 'context' | 'gap'

export interface DiffSideLine {
  kind: DiffSideKind
  text: string
}

export interface DiffSide {
  texts: string[]
  rows: number[]
}

export interface DiffSides {
  older: DiffSide
  newer: DiffSide
}

export function diffSides(lines: readonly DiffSideLine[]): DiffSides {
  const older: DiffSide = { texts: [], rows: [] }
  const newer: DiffSide = { texts: [], rows: [] }
  lines.forEach((line, index) => {
    if (line.kind === 'gap') return
    if (line.kind !== 'add') {
      older.rows.push(index)
      older.texts.push(line.text)
    }
    if (line.kind !== 'remove') {
      newer.rows.push(index)
      newer.texts.push(line.text)
    }
  })
  return { older, newer }
}

export function placeHighlighted<T>(args: {
  lineCount: number
  sides: readonly { side: DiffSide; highlighted: readonly T[] }[]
}): (T | null)[] {
  const rows: (T | null)[] = Array.from({ length: args.lineCount }, () => null)
  for (const { side, highlighted } of args.sides) {
    side.rows.forEach((row, index) => {
      rows[row] = highlighted[index] ?? null
    })
  }
  return rows
}
