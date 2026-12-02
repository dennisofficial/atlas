import { describe, expect, it } from 'bun:test'

import type { PaneEventState } from '../pane-events'
import {
  applyPaneState,
  paneStateOf,
  removePaneState,
  resetPaneStates,
  subscribePaneState,
} from '../pane-state'

const event = (overrides: Partial<PaneEventState> = {}): PaneEventState => ({
  kind: 'state',
  id: 'pane:thread-1:tab-1',
  url: 'https://example.com/a',
  title: 'Example',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  history: { entries: ['https://example.com/a'], index: 0 },
  error: null,
  crashed: false,
  ...overrides,
})

describe('the native pane state', () => {
  it('keeps one record per pane id', () => {
    resetPaneStates()
    applyPaneState(event())
    applyPaneState(event({ url: 'https://example.com/b', loading: true }))
    expect(paneStateOf('pane:thread-1:tab-1')).toMatchObject({
      url: 'https://example.com/b',
      loading: true,
    })
  })

  it('tells listeners each time a record changes or goes away', () => {
    resetPaneStates()
    let seen = 0
    const stop = subscribePaneState(() => {
      seen += 1
    })
    applyPaneState(event())
    removePaneState('pane:thread-1:tab-1')
    removePaneState('pane:thread-1:tab-1')
    stop()
    applyPaneState(event())
    expect(seen).toBe(2)
  })

  it('reports no record for a pane it has never heard of', () => {
    resetPaneStates()
    expect(paneStateOf('pane:thread-1:tab-9')).toBeUndefined()
  })
})
