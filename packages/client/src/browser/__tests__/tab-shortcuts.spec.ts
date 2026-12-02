import { describe, expect, it } from 'bun:test'

import { numberedBrowserTabId, relativeBrowserTabId } from '../tab-shortcuts'

const TABS = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

describe('relativeBrowserTabId', () => {
  it('moves forward and backward between tabs, wrapping at either end', () => {
    expect(relativeBrowserTabId({ tabs: TABS, activeId: 'a', offset: 1 })).toBe('b')
    expect(relativeBrowserTabId({ tabs: TABS, activeId: 'c', offset: 1 })).toBe('a')
    expect(relativeBrowserTabId({ tabs: TABS, activeId: 'a', offset: -1 })).toBe('c')
    expect(relativeBrowserTabId({ tabs: TABS, activeId: 'b', offset: -1 })).toBe('a')
  })

  it('starts at the first tab forward and the last tab backward when none is active', () => {
    expect(relativeBrowserTabId({ tabs: TABS, activeId: undefined, offset: 1 })).toBe('a')
    expect(relativeBrowserTabId({ tabs: TABS, activeId: 'gone', offset: -1 })).toBe('c')
  })

  it('has no tab to select without tabs', () => {
    expect(relativeBrowserTabId({ tabs: [], activeId: 'a', offset: 1 })).toBeUndefined()
  })
})

describe('numberedBrowserTabId', () => {
  it('selects a tab by its zero-based position', () => {
    expect(numberedBrowserTabId({ tabs: TABS, index: 0 })).toBe('a')
    expect(numberedBrowserTabId({ tabs: TABS, index: 2 })).toBe('c')
  })

  it('takes index eight as the last tab', () => {
    expect(numberedBrowserTabId({ tabs: TABS, index: 8 })).toBe('c')
    expect(numberedBrowserTabId({ tabs: [], index: 8 })).toBeUndefined()
  })

  it('selects nothing for a missing tab or an index out of range', () => {
    expect(numberedBrowserTabId({ tabs: TABS, index: 4 })).toBeUndefined()
    expect(numberedBrowserTabId({ tabs: TABS, index: 9 })).toBeUndefined()
    expect(numberedBrowserTabId({ tabs: TABS, index: -1 })).toBeUndefined()
  })
})
