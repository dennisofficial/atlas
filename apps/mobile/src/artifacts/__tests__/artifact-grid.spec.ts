import { describe, expect, it } from 'bun:test'

import {
  ARTIFACT_GRID_GAP,
  artifactCellWidthOf,
  artifactColumnCountOf,
} from '../artifact-grid-layout'

const contentWidthAt = ({ windowWidth }: { windowWidth: number }): number => windowWidth - 16 * 2

const columnsAt = ({ windowWidth }: { windowWidth: number }): number =>
  artifactColumnCountOf({ width: contentWidthAt({ windowWidth }) })

describe('artifactColumnCountOf', () => {
  it('shows three columns at the Duo width of 669', () => {
    expect(columnsAt({ windowWidth: 669 })).toBe(3)
  })

  it('shows two columns at the phone widths of 382 and 390', () => {
    expect(columnsAt({ windowWidth: 382 })).toBe(2)
    expect(columnsAt({ windowWidth: 390 })).toBe(2)
  })

  it('shows one column when the padded width cannot fit two cards', () => {
    expect(artifactColumnCountOf({ width: 288 })).toBe(1)
    expect(artifactColumnCountOf({ width: 0 })).toBe(1)
  })

  it('never asks for more than three columns', () => {
    expect(artifactColumnCountOf({ width: 4000 })).toBe(3)
  })
})

describe('artifactCellWidthOf', () => {
  it('fills the padded width with the gaps between columns', () => {
    for (const windowWidth of [320, 382, 390, 669, 900]) {
      const width = contentWidthAt({ windowWidth })
      const columns = artifactColumnCountOf({ width })
      const total =
        artifactCellWidthOf({ width, columns }) * columns + ARTIFACT_GRID_GAP * (columns - 1)
      expect(total).toBeCloseTo(width, 5)
    }
  })

  it('never returns a negative width', () => {
    expect(artifactCellWidthOf({ width: 0, columns: 3 })).toBe(0)
  })
})
