import { describe, expect, it } from 'bun:test'

import {
  activeTabOf,
  currentUrlOf,
  freshBrowser,
  openTab,
} from '../../../../data/preview-browser/browser-model'
import type { PaneEventState } from '../pane-events'
import { adoptedPaneTab, appliedPaneState, closedPaneTab } from '../pane-model-sync'

const event = (overrides: Partial<PaneEventState> = {}): PaneEventState => ({
  kind: 'state',
  id: 'pane:thread-1:tab-1',
  url: 'https://example.com/c',
  title: 'Third',
  loading: false,
  canGoBack: true,
  canGoForward: true,
  history: {
    entries: ['https://example.com/a', 'https://example.com/b', 'https://example.com/c'],
    index: 1,
  },
  error: null,
  crashed: false,
  ...overrides,
})

describe('mirroring native history into the saved model', () => {
  it('takes the native entries and index rather than guessing neighbours', () => {
    const state = { ...freshBrowser(), tabs: [], activeId: undefined, nextId: 1 }
    const opened = openTab({ state, url: 'https://example.com/start' })
    const tabId = opened.activeId ?? ''
    const next = appliedPaneState({ state: opened, tabId, event: event({ id: tabId }) })
    const tab = activeTabOf(next)
    expect(tab?.history).toEqual([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.com/c',
    ])
    expect(tab?.index).toBe(1)
    expect(tab === undefined ? '' : currentUrlOf(tab)).toBe('https://example.com/b')
    expect(tab?.title).toBe('Third')
  })

  it('clamps an index that sits past the entries it was given', () => {
    const state = { ...freshBrowser(), tabs: [], activeId: undefined, nextId: 1 }
    const opened = openTab({ state, url: 'https://example.com/start' })
    const tabId = opened.activeId ?? ''
    const next = appliedPaneState({
      state: opened,
      tabId,
      event: event({ history: { entries: ['https://example.com/a'], index: 4 } }),
    })
    expect(activeTabOf(next)?.index).toBe(0)
  })

  it('keeps the saved history while the engine has not committed a page yet', () => {
    const state = { ...freshBrowser(), tabs: [], activeId: undefined, nextId: 1 }
    const opened = openTab({ state, url: 'https://example.com/start' })
    const tabId = opened.activeId ?? ''
    const loading = appliedPaneState({
      state: opened,
      tabId,
      event: event({
        id: tabId,
        url: '',
        title: '',
        history: { entries: [], index: 0 },
      }),
    })
    expect(activeTabOf(loading)?.history).toEqual(['https://example.com/start'])
    expect(activeTabOf(loading)?.index).toBe(0)

    const restored = appliedPaneState({
      state: loading,
      tabId,
      event: event({
        id: tabId,
        history: {
          entries: ['https://example.com/start', 'https://example.com/next'],
          index: 1,
        },
      }),
    })
    expect(activeTabOf(restored)?.history).toEqual([
      'https://example.com/start',
      'https://example.com/next',
    ])
    expect(activeTabOf(restored)?.index).toBe(1)
  })

  it('adopts the native popup id under the opener session', () => {
    const state = { ...freshBrowser(), tabs: [], activeId: undefined, nextId: 1 }
    const opened = openTab({ state, url: 'https://example.com/start' })
    const next = adoptedPaneTab({ state: opened, id: 'tab-5f0f', url: 'about:blank' })
    expect(activeTabOf(next)?.id).toBe('tab-5f0f')
    expect(next.tabs).toHaveLength(2)
    expect(adoptedPaneTab({ state: next, id: 'tab-5f0f', url: 'about:blank' })).toBe(next)
  })

  it('removes the record of a page the shell closed', () => {
    const state = { ...freshBrowser(), tabs: [], activeId: undefined, nextId: 1 }
    const opened = openTab({ state, url: 'https://example.com/start' })
    const tabId = opened.activeId ?? ''
    const next = closedPaneTab({ state: opened, tabId })
    expect(next.tabs).toHaveLength(0)
  })
})
