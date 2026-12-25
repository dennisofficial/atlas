import { describe, expect, it } from 'bun:test'

import {
  activeTabOf,
  freshBrowser,
  openTab,
  titled,
  updateTab,
  type BrowserState,
} from '../../../../data/preview-browser/browser-model'
import { reportedLocation } from '../../report-navigation'
import type { PaneEventState } from '../pane-events'
import { appliedPaneState } from '../pane-model-sync'

const PAGE = 'https://app.example.com/pentests'
const NEXT = 'https://app.example.com/reports'

const savedTab = (): BrowserState => {
  const opened = openTab({
    state: { ...freshBrowser(), tabs: [], activeId: undefined },
    url: PAGE,
    id: 'tab-1',
  })
  return updateTab({
    state: opened,
    id: 'tab-1',
    change: (tab) => titled({ tab, title: 'Pentests' }),
  })
}

const event = (overrides: Partial<PaneEventState> = {}): PaneEventState => ({
  kind: 'state',
  id: 'pane:s1:tab-1',
  url: PAGE,
  title: PAGE,
  loading: true,
  canGoBack: false,
  canGoForward: false,
  history: { entries: [PAGE], index: 0 },
  error: null,
  crashed: false,
  ...overrides,
})

const titleAfter = (args: {
  state?: BrowserState
  event: PaneEventState
  previousUrl?: string
}): string | undefined =>
  activeTabOf(
    appliedPaneState({
      state: args.state ?? savedTab(),
      tabId: 'tab-1',
      event: args.event,
      previousUrl: args.previousUrl,
    }),
  )?.title

describe('the saved title of a native tab', () => {
  it('survives a restore, where the engine names the page by its address', () => {
    expect(titleAfter({ event: event() })).toBe('Pentests')
    expect(titleAfter({ event: event({ title: 'app.example.com/pentests' }) })).toBe('Pentests')
    expect(titleAfter({ event: event({ title: '' }) })).toBe('Pentests')
  })

  it('survives a page that fails to load', () => {
    const failed = event({
      title: 'app.example.com/pentests',
      loading: false,
      error: 'ERR_CONNECTION_REFUSED',
    })
    expect(titleAfter({ event: failed, previousUrl: PAGE })).toBe('Pentests')
  })

  it('follows the title the page gives itself', () => {
    expect(titleAfter({ event: event({ title: 'Pentests (3)' }), previousUrl: PAGE })).toBe(
      'Pentests (3)',
    )
  })

  it('does not pass to the next page', () => {
    const moved = reportedLocation({ state: savedTab(), tabId: 'tab-1', url: NEXT })
    const committed = event({
      url: NEXT,
      title: 'app.example.com/reports',
      history: { entries: [PAGE, NEXT], index: 1 },
    })
    expect(titleAfter({ state: moved, event: committed, previousUrl: PAGE })).toBeUndefined()
  })

  it('leaves the saved state alone when a report changes nothing', () => {
    const state = savedTab()
    expect(appliedPaneState({ state, tabId: 'tab-1', event: event(), previousUrl: PAGE })).toBe(
      state,
    )
  })
})
