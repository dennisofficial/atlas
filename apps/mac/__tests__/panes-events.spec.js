import { describe, expect, test } from 'bun:test'

import {
  lastStateOf,
  layersWith,
  registryWith,
  RECT,
  statesOf,
  URL_A,
  URL_B,
} from './pane-fixture.js'

const start = () => {
  const events = []
  const made = registryWith(undefined, { emit: (event) => events.push(event) })
  return { ...made, events }
}

describe('createPaneRegistry reports the page it actually shows', () => {
  test('starts loading as soon as a page is asked for', () => {
    const { registry, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    expect(lastStateOf(events, 'a')).toMatchObject({
      kind: 'state',
      id: 'a',
      loading: true,
      error: null,
      crashed: false,
    })
  })

  test('stops the spinner when the page settles', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['did-stop-loading']()
    expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: null })
  })

  test('names the destination it could not reach and keeps the visible page honest', () => {
    const navigations = []
    const events = []
    const { registry, at } = registryWith(undefined, {
      emit: (event) => events.push(event),
      onNavigate: (report) => navigations.push(report),
    })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    navigations.length = 0
    at('a').handlers['did-fail-load']({}, -105, 'ERR_NAME_NOT_RESOLVED', URL_B, true)
    expect(lastStateOf(events, 'a')).toMatchObject({
      loading: false,
      url: URL_A,
      error: `ERR_NAME_NOT_RESOLVED ${URL_B}`,
      crashed: false,
    })
    expect(navigations).toEqual([{ id: 'a', url: URL_A }])
  })

  test('ignores a failed sub frame and an aborted load', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    events.length = 0
    at('a').handlers['did-fail-load']({}, -3, 'ERR_ABORTED', URL_B, true)
    at('a').handlers['did-fail-load']({}, -105, 'ERR', URL_B, false)
    expect(statesOf(events)).toEqual([])
  })

  test('reports a crashed renderer', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['render-process-gone']({}, { reason: 'crashed' })
    expect(lastStateOf(events, 'a')).toMatchObject({ crashed: true, loading: false })
  })

  test('clears the crash and the error on retry', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['render-process-gone']({}, { reason: 'crashed' })
    registry.apply({ kind: 'reload', id: 'a' })
    expect(lastStateOf(events, 'a')).toMatchObject({
      loading: true,
      error: null,
      crashed: false,
    })
    expect(at('a').history).toEqual(['reload'])
  })

  test('stops the spinner on stop without reporting an error', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'stop', id: 'a' })
    expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: null })
    expect(at('a').history).toEqual(['stop'])
  })

  test('returns a stopped page to the one native history still holds', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').entries = [URL_A]
    at('a').activeIndex = 0
    registry.apply({ kind: 'navigate', id: 'a', url: URL_B })
    registry.apply({ kind: 'stop', id: 'a' })
    expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: null })
    registry.apply({ kind: 'reload', id: 'a' })
    expect(at('a').loads).toEqual([URL_A, URL_B, URL_A])
    expect(at('a').history).toEqual(['stop'])
  })

  test('reports the history the page holds with its title and capabilities', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').entries = [URL_A, URL_B]
    at('a').activeIndex = 1
    at('a').url = URL_B
    at('a').title = 'Inbox'
    at('a').handlers['did-navigate']({}, URL_B)
    at('a').handlers['page-title-updated']({}, 'Inbox')
    expect(lastStateOf(events, 'a')).toMatchObject({
      title: 'Inbox',
      canGoBack: true,
      canGoForward: false,
      history: { entries: [URL_A, URL_B], index: 1 },
    })
  })

  test('reports the state of the shown page to a window it attaches to', () => {
    const { registry, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    events.length = 0
    registry.attach({ win: { isDestroyed: () => false }, layers: layersWith() })
    expect(lastStateOf(events, 'a')).toMatchObject({ kind: 'state', id: 'a', url: URL_A })
  })
})

describe('createPaneRegistry keeps its history off a page that has not committed', () => {
  test('sends no history while the destination is still pending', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').entries = [URL_A]
    at('a').activeIndex = 0
    at('a').handlers['did-stop-loading']()
    at('a').holdUrls = [URL_B]
    registry.apply({ kind: 'navigate', id: 'a', url: URL_B })
    expect(lastStateOf(events, 'a')).toMatchObject({
      loading: true,
      url: URL_A,
      history: { entries: [], index: 0 },
      canGoBack: false,
    })
  })

  test('sends the real history once the destination commits', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').holdUrls = [URL_B]
    registry.apply({ kind: 'navigate', id: 'a', url: URL_B })
    at('a').entries = [URL_A, URL_B]
    at('a').activeIndex = 1
    at('a').url = URL_B
    at('a').handlers['did-navigate']({}, URL_B)
    expect(lastStateOf(events, 'a')).toMatchObject({
      url: URL_B,
      history: { entries: [URL_A, URL_B], index: 1 },
      canGoBack: true,
    })
  })

  test('sends no history for a destination that failed to load', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').entries = [URL_A]
    at('a').activeIndex = 0
    at('a').handlers['did-fail-load']({}, -105, 'ERR_NAME_NOT_RESOLVED', URL_B, true)
    expect(lastStateOf(events, 'a')).toMatchObject({
      url: URL_A,
      history: { entries: [], index: 0 },
      error: `ERR_NAME_NOT_RESOLVED ${URL_B}`,
    })
  })

  test('leaves the history of a back or forward command alone until it commits', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT })
    at('a').entries = [URL_A, URL_B]
    at('a').activeIndex = 1
    at('a').handlers['did-stop-loading']()
    const settled = lastStateOf(events, 'a')
    registry.apply({ kind: 'back', id: 'a' })
    expect(lastStateOf(events, 'a')).toMatchObject({
      loading: true,
      history: settled.history,
      canGoBack: settled.canGoBack,
      canGoForward: settled.canGoForward,
    })
  })
})
