import { describe, expect, it } from 'bun:test'
import { EChangeFileStatus, type ChangedFile } from '@dltech/atlas-protocol'
import { EChangeDiffLine, type ChangeDiffLine } from '@dltech/atlas-session-details'

import {
  changeBinaryTextOf,
  changeDiffRowsOf,
  changePageKindOf,
  changeRowsToggleLabelOf,
  EChangePageKind,
  renameNoteOf,
  servedSidesMatch,
} from '../change-diff-model'

describe('servedSidesMatch', () => {
  const file = {
    path: 'src/app.ts',
    oldPath: null,
    status: EChangeFileStatus.Modified,
    additions: 1,
    deletions: 1,
    binary: false,
    size: 10,
    baseHash: 'base-a',
    currentHash: 'current-a',
  }

  it('matches when the served hashes are the listed ones', () => {
    expect(servedSidesMatch({ file, baseHash: 'base-a', currentHash: 'current-a' })).toBe(true)
  })

  it('refuses a current side the pod snapshotted after the list was read', () => {
    expect(servedSidesMatch({ file, baseHash: 'base-a', currentHash: 'current-b' })).toBe(false)
  })

  it('matches a side with no content by its null hash', () => {
    expect(
      servedSidesMatch({
        file: { ...file, baseHash: null },
        baseHash: null,
        currentHash: 'current-a',
      }),
    ).toBe(true)
  })
})

const fileOf = (overrides: Partial<ChangedFile> = {}): ChangedFile => ({
  path: 'src/app.ts',
  oldPath: null,
  status: EChangeFileStatus.Modified,
  additions: 4,
  deletions: 2,
  binary: false,
  size: 120,
  baseHash: 'base-hash',
  currentHash: 'current-hash',
  ...overrides,
})

const lines: readonly ChangeDiffLine[] = [
  { kind: EChangeDiffLine.Gap, text: '9 unchanged lines' },
  { kind: EChangeDiffLine.Remove, text: 'old', oldNumber: 10 },
  { kind: EChangeDiffLine.Add, text: 'new', newNumber: 10 },
  { kind: EChangeDiffLine.Context, text: 'kept', oldNumber: 11, newNumber: 11 },
  { kind: EChangeDiffLine.Add, text: 'more', newNumber: 12 },
]

describe('changeDiffRowsOf', () => {
  it('pads both gutters to the widest line number and marks each row', () => {
    expect(changeDiffRowsOf({ lines }).rows.map((row) => row.text)).toEqual([
      '9 unchanged lines',
      '10    - old',
      '   10 + new',
      '11 11   kept',
      '   12 + more',
    ])
  })

  it('caps the rows and counts what is hidden', () => {
    const capped = changeDiffRowsOf({ lines, cap: 2 })
    expect(capped.rows).toHaveLength(2)
    expect(capped.total).toBe(5)
    expect(capped.hidden).toBe(3)
  })
})

describe('changeRowsToggleLabelOf', () => {
  it('names the action and the total', () => {
    expect(changeRowsToggleLabelOf({ expanded: false, total: 900 })).toBe('Show all 900 lines')
    expect(changeRowsToggleLabelOf({ expanded: true, total: 900 })).toBe('Show fewer lines')
  })
})

describe('changePageKindOf', () => {
  it('shows a text diff for a changed text file', () => {
    expect(changePageKindOf(fileOf())).toBe(EChangePageKind.Diff)
  })

  it('shows an image for an image path', () => {
    expect(changePageKindOf(fileOf({ path: 'shots/plan.png' }))).toBe(EChangePageKind.Image)
    expect(changePageKindOf(fileOf({ path: 'walkthrough.mp4' }))).toBe(EChangePageKind.Binary)
  })

  it('names a binary file', () => {
    expect(changePageKindOf(fileOf({ binary: true }))).toBe(EChangePageKind.Binary)
    expect(changePageKindOf(fileOf({ baseHash: null, currentHash: null }))).toBe(
      EChangePageKind.Empty,
    )
  })
})

describe('changeBinaryTextOf', () => {
  it('sizes a binary file when the size is known', () => {
    expect(changeBinaryTextOf(fileOf({ binary: true, size: 12_700 }))).toBe('Binary file — 12.4 KB')
    expect(changeBinaryTextOf(fileOf({ binary: true, size: null }))).toBe('Binary file')
  })
})

describe('renameNoteOf', () => {
  it('names the old path of a rename only', () => {
    expect(renameNoteOf(fileOf({ oldPath: 'src/old.ts' }))).toBe('renamed from src/old.ts')
    expect(renameNoteOf(fileOf())).toBeUndefined()
    expect(renameNoteOf(fileOf({ oldPath: 'src/app.ts' }))).toBeUndefined()
  })
})
