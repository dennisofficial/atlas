import { describe, expect, test } from 'bun:test'

import { validCommand } from '../pane-command.js'
import { registryWith, RECT, URL_A, URL_B } from './pane-fixture.js'

const start = () => {
  const events = []
  const made = registryWith(undefined, { emit: (event) => events.push(event) })
  made.registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
  return { ...made, events }
}

describe('validCommand for the browser commands', () => {
  test('accepts a hard reload and a stop of the find session', () => {
    expect(validCommand({ kind: 'reloadIgnoringCache' })).toBe(true)
    expect(validCommand({ kind: 'stopFind' })).toBe(true)
  })

  test('accepts the three zoom directions and nothing else', () => {
    for (const direction of ['in', 'out', 'reset']) {
      expect(validCommand({ kind: 'zoom', direction })).toBe(true)
    }
    expect(validCommand({ kind: 'zoom', direction: 'up' })).toBe(false)
    expect(validCommand({ kind: 'zoom' })).toBe(false)
  })

  test('accepts a find with text and both booleans', () => {
    expect(validCommand({ kind: 'find', text: 'atlas', forward: true, next: false })).toBe(true)
    expect(validCommand({ kind: 'find', text: '', forward: true, next: false })).toBe(false)
    expect(validCommand({ kind: 'find', text: 'atlas', forward: 'yes', next: false })).toBe(false)
    expect(validCommand({ kind: 'find', text: 'atlas', forward: true })).toBe(false)
  })
})

describe('the hard reload command', () => {
  test('reloads the current page without its cache', () => {
    const { registry, at } = start()
    registry.apply({ kind: 'reloadIgnoringCache', id: 'a' })
    expect(at('a').history).toEqual(['reload-ignoring-cache'])
  })

  test('loads a destination the page never committed again', () => {
    const { registry, at } = start()
    at('a').holdUrls = [URL_B]
    registry.apply({ kind: 'navigate', id: 'a', url: URL_B })
    registry.apply({ kind: 'reloadIgnoringCache', id: 'a' })
    expect(at('a').loads).toEqual([URL_A, URL_B, URL_B])
    expect(at('a').history).toEqual([])
  })
})

describe('the zoom command', () => {
  test('steps the level of its own pane and clamps it', () => {
    const { registry, at } = start()
    registry.apply({ kind: 'zoom', id: 'a', direction: 'in' })
    expect(at('a').zoomLevel).toBe(0.5)
    registry.apply({ kind: 'zoom', id: 'a', direction: 'out' })
    registry.apply({ kind: 'zoom', id: 'a', direction: 'out' })
    expect(at('a').zoomLevel).toBe(-0.5)
    at('a').zoomLevel = 9
    registry.apply({ kind: 'zoom', id: 'a', direction: 'in' })
    expect(at('a').zoomLevel).toBe(9)
    at('a').zoomLevel = -7
    registry.apply({ kind: 'zoom', id: 'a', direction: 'out' })
    expect(at('a').zoomLevel).toBe(-7)
    registry.apply({ kind: 'zoom', id: 'a', direction: 'reset' })
    expect(at('a').zoomLevel).toBe(0)
  })
})

describe('the find commands', () => {
  test('asks the page to find the text and keeps the request with the pane', () => {
    const { registry, at } = start()
    registry.apply({ kind: 'find', id: 'a', text: 'atlas', forward: true, next: false })
    expect(at('a').finds).toEqual([{ text: 'atlas', options: { forward: true, findNext: false } }])
    expect(at('a').findRequestId).toBe(1)
  })

  test('clears the selection and forgets the request id', () => {
    const { registry, at } = start()
    registry.apply({ kind: 'find', id: 'a', text: 'atlas', forward: true, next: false })
    registry.apply({ kind: 'stopFind', id: 'a' })
    expect(at('a').stoppedFinds).toEqual(['clearSelection'])
  })
})

describe('the find result event', () => {
  test('reports the match count of the request the pane holds', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'find', id: 'a', text: 'atlas', forward: true, next: false })
    events.length = 0
    at('a').handlers['found-in-page'](
      {},
      {
        requestId: 1,
        activeMatchOrdinal: 2,
        matches: 5,
        finalUpdate: true,
      },
    )
    expect(events).toEqual([
      {
        kind: 'find-result',
        id: 'a',
        text: 'atlas',
        activeMatchOrdinal: 2,
        matches: 5,
        finalUpdate: true,
      },
    ])
  })

  test('drops a stale request and sanitizes the counts', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'find', id: 'a', text: 'atlas', forward: true, next: false })
    events.length = 0
    at('a').handlers['found-in-page']({}, { requestId: 99, matches: 5, finalUpdate: true })
    expect(events).toEqual([])
    at('a').handlers['found-in-page'](
      {},
      {
        requestId: 1,
        activeMatchOrdinal: 'two',
        matches: -1,
        finalUpdate: 'yes',
      },
    )
    expect(events).toEqual([
      {
        kind: 'find-result',
        id: 'a',
        text: 'atlas',
        activeMatchOrdinal: 0,
        matches: 0,
        finalUpdate: false,
      },
    ])
  })

  test('forgets the request once the page navigates', () => {
    const { registry, at, events } = start()
    registry.apply({ kind: 'find', id: 'a', text: 'atlas', forward: true, next: false })
    at('a').handlers['did-navigate']({}, URL_B)
    events.length = 0
    at('a').handlers['found-in-page']({}, { requestId: 1, matches: 1, finalUpdate: true })
    expect(events).toEqual([])
  })
})
