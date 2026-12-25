import { describe, expect, it } from 'bun:test'

import { parsePaneEvent, type PaneEventState } from '../pane-events'

const state = (overrides: Record<string, unknown> = {}): unknown => ({
  kind: 'state',
  id: 'pane:thread-1:tab-1',
  url: 'https://example.com/a',
  title: 'Example',
  loading: false,
  canGoBack: false,
  canGoForward: true,
  history: { entries: ['https://example.com/a', 'https://example.com/b'], index: 0 },
  error: null,
  crashed: false,
  ...overrides,
})

describe('parsePaneEvent', () => {
  it('reads a full state report', () => {
    expect(parsePaneEvent(state())).toEqual(state() as PaneEventState)
  })

  it('reads a favicon, no favicon, and an older app that reports neither', () => {
    const favicon = 'data:image/png;base64,AAAA'
    expect(parsePaneEvent(state({ favicon }))).toMatchObject({ favicon })
    expect(parsePaneEvent(state({ favicon: null }))).toMatchObject({ favicon: null })
    expect(parsePaneEvent(state())).not.toBeNull()
  })

  it('keeps an about:blank popup it can read', () => {
    const popup = {
      kind: 'popup',
      id: 'tab-9',
      openerId: 'pane:thread-1:tab-1',
      url: 'about:blank',
    }
    expect(parsePaneEvent(popup)).toEqual(popup)
  })

  it('reads review close and discard reports', () => {
    expect(parsePaneEvent({ kind: 'closed', id: 'pane:thread-1:tab-1' })).not.toBeNull()
    expect(parsePaneEvent({ kind: 'discarded', id: 'pane:thread-1:tab-1' })).not.toBeNull()
  })

  it('reads a tab the app opened in the background, with no opener', () => {
    const opened = { kind: 'opened', id: 'pane:thread-1:tab-9', url: 'https://example.com/new' }
    expect(parsePaneEvent(opened)).toEqual(opened)
    expect(parsePaneEvent({ kind: 'opened', id: 'pane:thread-1:tab-9' })).toBeNull()
  })

  it('drops a report it cannot read', () => {
    expect(parsePaneEvent(null)).toBeNull()
    expect(parsePaneEvent(state({ loading: 'yes' }))).toBeNull()
    expect(parsePaneEvent(state({ id: '' }))).toBeNull()
    expect(parsePaneEvent(state({ history: { entries: [], index: -1 } }))).toBeNull()
    expect(parsePaneEvent({ kind: 'titled', id: 'pane:thread-1:tab-1' })).toBeNull()
  })
})
