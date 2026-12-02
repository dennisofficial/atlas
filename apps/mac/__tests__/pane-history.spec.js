import { describe, expect, test } from 'bun:test'

import {
  boundedHistory,
  historyOf,
  MAX_PANE_HISTORY,
  restoreInto,
  validHistory,
} from '../pane-history.js'

const entriesOf = (count) =>
  Array.from({ length: count }, (_, index) => `https://example.com/${index}`)

describe('boundedHistory', () => {
  test('leaves a short history alone', () => {
    const entries = entriesOf(3)
    expect(boundedHistory({ entries, index: 1 })).toEqual({ entries, index: 1 })
  })

  test('keeps the active entry and the forward entries it can still reach', () => {
    const entries = entriesOf(80)
    const bounded = boundedHistory({ entries, index: 0 })
    expect(bounded.entries).toHaveLength(MAX_PANE_HISTORY)
    expect(bounded.entries[0]).toBe('https://example.com/0')
    expect(bounded.index).toBe(0)
  })

  test('centres the window on the active entry rather than slicing the tail', () => {
    const entries = entriesOf(80)
    const bounded = boundedHistory({ entries, index: 45 })
    expect(bounded.entries).toHaveLength(MAX_PANE_HISTORY)
    expect(bounded.entries[bounded.index]).toBe('https://example.com/45')
    expect(bounded.entries.at(-1)).toBe('https://example.com/69')
  })

  test('stops at the end of a long history without losing the active entry', () => {
    const entries = entriesOf(80)
    const bounded = boundedHistory({ entries, index: 79 })
    expect(bounded.entries).toHaveLength(MAX_PANE_HISTORY)
    expect(bounded.entries[bounded.index]).toBe('https://example.com/79')
  })
})

describe('historyOf', () => {
  test('reads the urls and the active index of a page', () => {
    const history = historyOf({
      getAllEntries: () => entriesOf(2).map((url) => ({ url })),
      getActiveIndex: () => 1,
    })
    expect(history).toEqual({ entries: entriesOf(2), index: 1 })
  })

  test('reads a fresh page that has no active entry as the first entry', () => {
    const history = historyOf({
      getAllEntries: () => [],
      getActiveIndex: () => -1,
    })
    expect(history).toEqual({ entries: [], index: 0 })
  })
})

describe('validHistory', () => {
  test('accepts an index that names an entry', () => {
    expect(validHistory({ entries: entriesOf(2), index: 1 })).toBe(true)
  })

  test('refuses an empty history and an index past the end', () => {
    expect(validHistory({ entries: [], index: 0 })).toBe(false)
    expect(validHistory({ entries: entriesOf(1), index: 1 })).toBe(false)
    expect(validHistory({ entries: entriesOf(1), index: 0.5 })).toBe(false)
    expect(validHistory({ entries: [''], index: 0 })).toBe(false)
    expect(validHistory(undefined)).toBe(false)
  })
})

describe('restoreInto', () => {
  test('restores the urls and the index a tab was saved with', () => {
    const restored = []
    restoreInto({
      navigationHistory: { restore: (value) => restored.push(value) },
      history: { entries: entriesOf(2), index: 1 },
    })
    expect(restored).toEqual([
      { entries: entriesOf(2).map((url) => ({ url, title: url })), index: 1 },
    ])
  })
})
