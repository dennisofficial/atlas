import { describe, expect, test } from 'bun:test'

import { registryWith, RECT, URL_A, URL_B } from './pane-fixture.js'

const A = '3f7c1a0e-9b2d-4c5f-8a61-2de4c7b09f13'
const B = '0d5b8f27-4c61-4a9e-9b3d-71f2c6e08a54'
const ONE = 'pane:s1:tab-1'
const TWO = 'pane:s1:tab-2'
const OTHER = 'pane:s2:tab-1'

describe('the pane registry profiles', () => {
  test('creates each pane in the profile its show names, defaulting when it names none', () => {
    const { registry, creates } = registryWith()
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: A })
    registry.apply({ kind: 'show', id: TWO, url: URL_B, rect: RECT })
    expect(creates).toEqual([
      { id: ONE, profileId: A },
      { id: TWO, profileId: 'default' },
    ])
  })

  test('keeps a pane whose show names the same profile', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: A })
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: A })
    expect(at(ONE).loads).toEqual([URL_A])
  })

  test('discards every pane of the session when its profile changes', () => {
    const events = []
    const { registry, released, creates } = registryWith(undefined, {
      emit: (event) => events.push(event),
    })
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: A })
    registry.apply({ kind: 'show', id: TWO, url: URL_B, rect: RECT, profileId: A })
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: B })

    expect(released).toEqual([ONE, TWO])
    expect(creates).toEqual([
      { id: ONE, profileId: A },
      { id: TWO, profileId: A },
      { id: ONE, profileId: B },
    ])
    expect(registry.ids()).toEqual([ONE])
    expect(registry.has(TWO)).toBe(false)
    expect(events.filter((event) => event.kind === 'discarded').map((event) => event.id)).toEqual([
      ONE,
      TWO,
    ])
  })

  test('leaves another session on its own profile alone', () => {
    const { registry, released } = registryWith()
    registry.apply({ kind: 'show', id: OTHER, url: URL_A, rect: RECT, profileId: A })
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: B })

    expect(released).toEqual([])
    expect(registry.ids()).toEqual([OTHER, ONE])
  })

  test('treats a target without a session prefix as its own switch scope', () => {
    const { registry, released } = registryWith()
    registry.apply({ kind: 'show', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', url: URL_A, rect: RECT, profileId: A })

    expect(released).toEqual(['default'])
    expect(registry.ids()).toEqual(['default'])
  })

  test('opens a popup in the profile of its opener', () => {
    const { registry, at, popups } = registryWith()
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: A })
    const opened = at(ONE).openHandler({ url: URL_B, frameName: '', features: '' })
    const contents = opened.createWindow({ webPreferences: { partition: 'persist:other' } })

    expect(popups).toHaveLength(1)
    expect(popups[0].profileId).toBe(A)
    expect(popups[0].options.webPreferences.partition).toBe('persist:other')
    expect(contents).toBe(at(popups[0].id).contents)
    expect(registry.has(popups[0].id)).toBe(true)
  })

  test('refuses a popup whose opener the registry already discarded', () => {
    const events = []
    const { registry, created, at } = registryWith(undefined, {
      emit: (event) => events.push(event),
    })
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: A })
    const opened = at(ONE).openHandler({ url: URL_B, frameName: '', features: '' })
    registry.apply({ kind: 'show', id: ONE, url: URL_A, rect: RECT, profileId: B })
    events.length = 0

    expect(opened.createWindow()).toBeUndefined()
    expect(created).toEqual([])
    expect(events).toEqual([])
    expect(registry.ids()).toEqual([ONE])
  })
})
