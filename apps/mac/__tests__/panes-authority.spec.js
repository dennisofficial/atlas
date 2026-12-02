import { describe, expect, test } from 'bun:test'

import {
  activeTabOf,
  currentUrlOf,
  freshBrowser,
  navigated,
  openTab,
} from '../../web/src/features/threads/data/preview-browser/browser-model'
import { appliedPaneState } from '../../web/src/features/threads/panel/preview/desktop/pane-model-sync'
import { parsePaneEvent } from '../../web/src/features/threads/panel/preview/desktop/pane-events'
import { lastStateOf, registryWith, RECT, statesOf, URL_A, URL_B } from './pane-fixture.js'

const emptyBrowser = () => ({ ...freshBrowser(), tabs: [], activeId: undefined, nextId: 1 })

const mirror = (state, events, tabId) => {
  const at = lastStateOf(events, tabId)
  if (at === undefined) return state
  return appliedPaneState({ state, tabId, event: at })
}

describe('native state authority over the saved browser model', () => {
  test('a pending page never pulls a tab back to the page it is leaving', () => {
    const events = []
    const { registry, at } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.apply({ kind: 'show', id: 'tab-1', url: URL_A, rect: RECT })
    at('tab-1').entries = [URL_A]
    at('tab-1').activeIndex = 0
    at('tab-1').handlers['did-stop-loading']()

    const opened = openTab({ state: emptyBrowser(), url: URL_A, id: 'tab-1' })
    const typed = { ...opened, tabs: opened.tabs.map((tab) => navigated({ tab, url: URL_B })) }
    expect(currentUrlOf(activeTabOf(typed))).toBe(URL_B)

    at('tab-1').holdUrls = [URL_B]
    registry.apply({ kind: 'navigate', id: 'tab-1', url: URL_B })
    const pending = mirror(typed, events, 'tab-1')
    expect(currentUrlOf(activeTabOf(pending))).toBe(URL_B)

    at('tab-1').entries = [URL_A, URL_B]
    at('tab-1').activeIndex = 1
    at('tab-1').url = URL_B
    at('tab-1').handlers['did-navigate']({}, URL_B)
    const committed = mirror(pending, events, 'tab-1')
    const tab = activeTabOf(committed)
    expect(currentUrlOf(tab)).toBe(URL_B)
    expect(tab?.history).toEqual([URL_A, URL_B])
    expect(tab?.index).toBe(1)
    expect(statesOf(events).at(-1)).toMatchObject({
      history: { entries: [URL_A, URL_B], index: 1 },
    })
  })

  test('a page that failed to load leaves the model on the page the person asked for', () => {
    const events = []
    const { registry, at } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.apply({ kind: 'show', id: 'tab-1', url: URL_A, rect: RECT })
    at('tab-1').entries = [URL_A]
    at('tab-1').activeIndex = 0
    at('tab-1').handlers['did-stop-loading']()

    const opened = openTab({ state: emptyBrowser(), url: URL_A, id: 'tab-1' })
    const typed = { ...opened, tabs: opened.tabs.map((tab) => navigated({ tab, url: URL_B })) }
    at('tab-1').handlers['did-fail-load']({}, -105, 'ERR_NAME_NOT_RESOLVED', URL_B, true)
    const failed = mirror(typed, events, 'tab-1')
    expect(lastStateOf(events, 'tab-1')?.history.entries).toEqual([])
    expect(activeTabOf(failed)?.history).toEqual(activeTabOf(typed)?.history)
  })

  test('every snapshot a fresh page sends is one the client accepts', () => {
    const events = []
    const { registry, at } = registryWith(undefined, {
      emit: (event) => events.push(event),
      decorate: (state) => {
        state.activeIndex = -1
      },
    })
    registry.apply({ kind: 'show', id: 'tab-1', url: URL_A, rect: RECT })
    at('tab-1').handlers['did-fail-load']({}, -105, 'ERR_NAME_NOT_RESOLVED', URL_B, true)
    const parsed = events.filter((event) => event.kind === 'state').map(parsePaneEvent)
    expect(parsed.at(-1)).not.toBeNull()
    expect(parsed.filter((event) => event === null)).toEqual([])
    expect(parsed.at(-1)?.history).toEqual({ entries: [], index: 0 })
  })
})
