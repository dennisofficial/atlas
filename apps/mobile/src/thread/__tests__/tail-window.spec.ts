import { describe, expect, it } from 'bun:test'

import { EMessageAuthor, ERowKind, type ThreadRow } from '../rows'
import {
  earlierAnchorOf,
  emptyAnchorOf,
  resolveAnchor,
  revealPrependedAnchor,
  startIndexOf,
} from '../tail-window'

const rowsOf = (count: number): ThreadRow[] =>
  Array.from({ length: count }, (_, index) => ({
    kind: ERowKind.Message,
    id: `r${index}`,
    author: EMessageAuthor.Atlas,
    streaming: false,
  })) as unknown as ThreadRow[]

const SIZE = 4

describe('resolveAnchor', () => {
  it('stays empty while there are no rows', () => {
    const anchor = emptyAnchorOf('t1')
    expect(resolveAnchor({ anchor, threadId: 't1', rows: [], size: SIZE })).toBe(anchor)
  })

  it('anchors the first row of the newest window when rows arrive', () => {
    const next = resolveAnchor({
      anchor: emptyAnchorOf('t1'),
      threadId: 't1',
      rows: rowsOf(10),
      size: SIZE,
    })
    expect(next).toEqual({ threadId: 't1', rowId: 'r6' })
  })

  it('anchors the first row when the transcript is shorter than the window', () => {
    const next = resolveAnchor({
      anchor: emptyAnchorOf('t1'),
      threadId: 't1',
      rows: rowsOf(2),
      size: SIZE,
    })
    expect(next.rowId).toBe('r0')
  })

  it('keeps the anchor while new rows arrive at the end', () => {
    const anchor = { threadId: 't1', rowId: 'r6' }
    expect(resolveAnchor({ anchor, threadId: 't1', rows: rowsOf(14), size: SIZE })).toBe(anchor)
  })

  it('keeps the anchor while older rows arrive at the start', () => {
    const anchor = { threadId: 't1', rowId: 'r6' }
    const older = rowsOf(10).map((row) => ({ ...row, id: `x${row.id}` }) as ThreadRow)
    const rows = [...older, ...rowsOf(10)]
    expect(resolveAnchor({ anchor, threadId: 't1', rows, size: SIZE })).toBe(anchor)
    expect(startIndexOf({ anchor, rows })).toBe(16)
  })

  it('anchors again when the anchored row is gone', () => {
    const anchor = { threadId: 't1', rowId: 'gone' }
    expect(resolveAnchor({ anchor, threadId: 't1', rows: rowsOf(10), size: SIZE }).rowId).toBe('r6')
  })

  it('anchors again for another thread', () => {
    const anchor = { threadId: 't1', rowId: 'r0' }
    const next = resolveAnchor({ anchor, threadId: 't2', rows: rowsOf(10), size: SIZE })
    expect(next).toEqual({ threadId: 't2', rowId: 'r6' })
  })
})

describe('earlierAnchorOf', () => {
  it('moves the anchor up by one step', () => {
    const next = earlierAnchorOf({
      anchor: { threadId: 't1', rowId: 'r6' },
      rows: rowsOf(10),
      step: 4,
    })
    expect(next.rowId).toBe('r2')
  })

  it('stops at the first row', () => {
    const next = earlierAnchorOf({
      anchor: { threadId: 't1', rowId: 'r2' },
      rows: rowsOf(10),
      step: 4,
    })
    expect(next.rowId).toBe('r0')
    const again = earlierAnchorOf({ anchor: next, rows: rowsOf(10), step: 4 })
    expect(again).toBe(next)
  })
})

describe('revealPrependedAnchor', () => {
  const prepended = (count: number, existing: ThreadRow[]): ThreadRow[] => [
    ...rowsOf(count).map((row, index) => ({ ...row, id: `old${index}` }) as ThreadRow),
    ...existing,
  ]

  it('keeps the anchor until rows were prepended', () => {
    const anchor = { threadId: 't1', rowId: 'r0' }
    const next = revealPrependedAnchor({
      anchor,
      rows: rowsOf(3),
      firstRowIdBefore: 'r0',
      step: 4,
    })
    expect(next).toBe(anchor)
  })

  it('moves the anchor up so prepended rows are visible', () => {
    const next = revealPrependedAnchor({
      anchor: { threadId: 't1', rowId: 'r0' },
      rows: prepended(3, rowsOf(3)),
      firstRowIdBefore: 'r0',
      step: 4,
    })
    expect(next.rowId).toBe('old0')
  })
})
