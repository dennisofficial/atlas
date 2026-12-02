import { describe, expect, test } from 'bun:test'

import { stateEventOf } from '../pane-state.js'

const A = 'https://example.com/a'
const B = 'https://example.com/b'

function entryOf({ url, requested = url, index, loading = true }) {
  return {
    id: 'pane:s:tab-1',
    requested,
    loading,
    error: null,
    crashed: false,
    pane: {
      view: {
        webContents: {
          getURL: () => url,
          getTitle: () => 'Page',
          navigationHistory: {
            getAllEntries: () => [{ url: A }, { url: B }],
            getActiveIndex: () => index,
            canGoBack: () => index > 0,
            canGoForward: () => index < 1,
          },
        },
      },
    },
  }
}

describe('native navigation state authority', () => {
  test('holds history until the engine URL reaches a newly selected history entry', () => {
    const event = stateEventOf({ entry: entryOf({ url: B, index: 0 }) })
    expect(event.url).toBe(B)
    expect(event.loading).toBe(true)
    expect(event.history).toEqual({ entries: [], index: 0 })
    expect(event.canGoBack).toBe(false)
    expect(event.canGoForward).toBe(false)
  })

  test('publishes the coherent Back destination without replacing its forward entry', () => {
    const event = stateEventOf({ entry: entryOf({ url: A, index: 0, loading: false }) })
    expect(event.url).toBe(A)
    expect(event.history).toEqual({ entries: [A, B], index: 0 })
    expect(event.canGoForward).toBe(true)
  })

  test('keeps an explicit new navigation from adopting the previous page history', () => {
    const event = stateEventOf({
      entry: entryOf({ url: A, requested: B, index: 0 }),
    })
    expect(event.history).toEqual({ entries: [], index: 0 })
    expect(event.canGoForward).toBe(false)
  })
})
