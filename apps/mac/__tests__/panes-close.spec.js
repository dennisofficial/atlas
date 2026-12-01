import { describe, expect, test } from 'bun:test'

import { layersWith, registryWith, RECT, URL_A, URL_B, windowWith } from './pane-fixture.js'

describe('createPaneRegistry closes what it was asked to close', () => {
  test('destroys a closed tab exactly once', () => {
    const events = []
    const { registry, released } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.apply({ kind: 'show', id: 'pane:s1:tab-1', url: URL_A, rect: RECT })
    registry.apply({ kind: 'close', id: 'pane:s1:tab-1' })
    registry.apply({ kind: 'close', id: 'pane:s1:tab-1' })
    expect(released).toEqual(['pane:s1:tab-1'])
    expect(events.filter((event) => event.kind === 'closed')).toEqual([
      { kind: 'closed', id: 'pane:s1:tab-1' },
    ])
    expect(registry.size()).toBe(0)
  })

  test('discards every tab of a session it was told to close and leaves the others', () => {
    const events = []
    const { registry, released } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.apply({ kind: 'show', id: 'pane:s1:tab-1', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'pane:s1:tab-2', url: URL_B, rect: RECT })
    registry.apply({ kind: 'show', id: 'pane:s2:tab-1', url: URL_A, rect: RECT })
    expect(registry.apply({ kind: 'closeSession', sessionId: 's1' })).toBe(true)
    expect(released).toEqual(['pane:s1:tab-1', 'pane:s1:tab-2'])
    expect(registry.ids()).toEqual(['pane:s2:tab-1'])
    expect(events.filter((event) => event.kind === 'discarded')).toEqual([
      { kind: 'discarded', id: 'pane:s1:tab-1' },
      { kind: 'discarded', id: 'pane:s1:tab-2' },
    ])
    expect(events.filter((event) => event.kind === 'closed')).toEqual([])
  })

  test('reports a discarded tab again as closed when its page dies later', () => {
    const events = []
    const { registry, at } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.apply({ kind: 'show', id: 'pane:s1:tab-1', url: URL_A, rect: RECT })
    registry.apply({ kind: 'closeSession', sessionId: 's1' })
    at('pane:s1:tab-1').destroy()
    expect(events.filter((event) => event.kind === 'closed')).toEqual([])
    expect(
      events.filter((event) => event.id === 'pane:s1:tab-1' && event.kind !== 'state'),
    ).toEqual([{ kind: 'discarded', id: 'pane:s1:tab-1' }])
  })

  test('closes a tab of a session that holds a colon in its id', () => {
    const { registry, released } = registryWith()
    registry.apply({ kind: 'show', id: 'pane:s:1:tab-1', url: URL_A, rect: RECT })
    registry.apply({ kind: 'closeSession', sessionId: 's:1' })
    expect(released).toEqual(['pane:s:1:tab-1'])
  })
})

describe('createPaneRegistry forgets a page that closed itself', () => {
  test('reports closed once when the page destroys its own contents', () => {
    const events = []
    const layers = layersWith()
    const { registry, at } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.attach({ win: windowWith(), layers })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').destroy()
    expect(registry.size()).toBe(0)
    expect(layers.removed).toEqual(['a'])
    expect(events.filter((event) => event.kind === 'closed')).toEqual([{ kind: 'closed', id: 'a' }])
  })

  test('closes an explicitly closed page once when its contents die afterwards', () => {
    const events = []
    const { registry, at, released } = registryWith(undefined, {
      emit: (event) => events.push(event),
    })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'close', id: 'a' })
    at('a').destroy()
    expect(released).toEqual(['a'])
    expect(events.filter((event) => event.kind === 'closed')).toHaveLength(1)
  })

  test('stops reading a page whose contents are gone', () => {
    const events = []
    const { registry, at } = registryWith(undefined, { emit: (event) => events.push(event) })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').destroy()
    events.length = 0
    expect(() => at('a').handlers['did-start-loading']()).not.toThrow()
    expect(events.filter((event) => event.kind === 'state')).toEqual([])
  })

  test('destroys every target it holds', () => {
    const { registry, released } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'b', url: URL_A, rect: RECT })
    registry.destroy()
    expect(released).toEqual(['a', 'b'])
    expect(registry.size()).toBe(0)
  })
})
