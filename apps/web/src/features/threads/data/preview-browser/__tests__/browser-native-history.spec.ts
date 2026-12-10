import { describe, expect, it } from 'bun:test'

import { MAX_BROWSER_HISTORY } from '@dltech/atlas-protocol'

import {
  NEW_TAB_URL,
  activeTabOf,
  freshBrowser,
  navigated,
  openTab,
  withNativeHistory,
} from '../browser-model'

const A = 'https://3000-abcdefghij.byatlas.dev/'

describe('openTab with a native id', () => {
  it('adopts the native tab id and keeps numeric ids counting', () => {
    const state = openTab({ state: freshBrowser(), url: A, id: 'tab-4f0d2c1e' })
    expect(activeTabOf(state)?.id).toBe('tab-4f0d2c1e')
    expect(activeTabOf(state)?.history).toEqual([A])
    expect(state.nextId).toBe(2)
  })

  it('activates an existing native tab instead of duplicating it', () => {
    const opened = openTab({ state: freshBrowser(), url: A, id: 'tab-4f0d2c1e' })
    const again = openTab({ state: opened, url: A, id: 'tab-4f0d2c1e' })
    expect(again.tabs).toHaveLength(2)
    expect(again.activeId).toBe('tab-4f0d2c1e')
  })

  it('skips a numeric id a restored tab already holds', () => {
    const restored = openTab({ state: freshBrowser(), url: A, id: 'tab-2' })
    const opened = openTab({ state: restored })
    expect(opened.tabs.map((tab) => tab.id)).toEqual(['tab-1', 'tab-2', 'tab-3'])
    expect(opened.nextId).toBe(4)
  })
})

describe('withNativeHistory', () => {
  it('replaces history, index and title from the native snapshot', () => {
    const tab = activeTabOf(openTab({ state: freshBrowser(), url: A }))!
    const next = withNativeHistory({
      tab,
      history: { entries: [A, `${A}b`], index: 1 },
      title: 'Docs',
    })
    expect(next.history).toEqual([A, `${A}b`])
    expect(next.index).toBe(1)
    expect(next.title).toBe('Docs')
    expect(next.load).toBe(tab.load)
  })

  it('keeps the last entries bounded and shifts the index with them', () => {
    const tab = activeTabOf(openTab({ state: freshBrowser(), url: A }))!
    const entries = Array.from({ length: MAX_BROWSER_HISTORY + 10 }, (_, at) => `${A}p${at}`)
    const next = withNativeHistory({ tab, history: { entries, index: MAX_BROWSER_HISTORY + 5 } })
    expect(next.history).toHaveLength(MAX_BROWSER_HISTORY)
    expect(next.history[0]).toBe(`${A}p10`)
    expect(next.index).toBe(MAX_BROWSER_HISTORY - 5)
  })

  it('clamps an index the snapshot reports out of range', () => {
    const tab = activeTabOf(openTab({ state: freshBrowser(), url: A }))!
    const next = withNativeHistory({ tab, history: { entries: [A, `${A}b`], index: 9 } })
    expect(next.index).toBe(1)
  })

  it('ignores an empty snapshot and an unchanged one', () => {
    const tab = activeTabOf(openTab({ state: freshBrowser(), url: A }))!
    const moved = navigated({ tab, url: `${A}b` })
    expect(withNativeHistory({ tab: moved, history: { entries: [], index: 0 } })).toBe(moved)
    expect(
      withNativeHistory({ tab: moved, history: { entries: moved.history, index: moved.index } }),
    ).toBe(moved)
  })

  it('leaves the title alone when the snapshot carries none', () => {
    const tab = activeTabOf(openTab({ state: freshBrowser(), url: A }))!
    const titled = { ...tab, title: 'Docs' }
    const next = withNativeHistory({ tab: titled, history: { entries: [A], index: 0 } })
    expect(next.title).toBe('Docs')
  })

  it('keeps the active entry when the snapshot is longer than the window', () => {
    const tab = activeTabOf(openTab({ state: freshBrowser(), url: A }))!
    const entries = Array.from({ length: MAX_BROWSER_HISTORY + 10 }, (_, at) => `${A}p${at}`)
    const nearStart = withNativeHistory({ tab, history: { entries, index: 2 } })
    expect(nearStart.history).toHaveLength(MAX_BROWSER_HISTORY)
    expect(nearStart.index).toBe(2)
    expect(nearStart.history[nearStart.index]).toBe(`${A}p2`)

    const middle = withNativeHistory({ tab, history: { entries, index: 30 } })
    expect(middle.history).toHaveLength(MAX_BROWSER_HISTORY)
    expect(middle.history[middle.index]).toBe(`${A}p30`)
  })

  it('keeps the new tab placeholder when the snapshot holds it', () => {
    const tab = activeTabOf(freshBrowser())!
    expect(withNativeHistory({ tab, history: { entries: [NEW_TAB_URL], index: 0 } })).toBe(tab)
  })
})
