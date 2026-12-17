import { describe, expect, test } from 'bun:test'

import { RECT, URL_A, URL_B, registryWith } from './pane-fixture.js'

const setup = () => {
  const events = []
  const made = registryWith(undefined, { emit: (event) => events.push(event) })
  return { ...made, events }
}

const tabOf = ({ registry, tabId }) => registry.tabsOf('s1').find((tab) => tab.tabId === tabId)

describe('a tab opened in the background', () => {
  test('is painted at the size of the last shown tab and reported to the web', () => {
    const { registry, at, events } = setup()
    registry.apply({ kind: 'show', id: 'pane:s1:tab-1', url: URL_A, rect: RECT })

    const opened = registry.openBackground({ sessionId: 's1', url: URL_B })

    expect(opened.id.startsWith('pane:s1:tab-')).toBe(true)
    expect(tabOf({ registry, tabId: opened.tabId }).presented).toBe(false)
    expect(tabOf({ registry, tabId: opened.tabId }).id).toBe(opened.id)
    expect(at(opened.id).visible).toBe(true)
    expect(at(opened.id).loads).toEqual([URL_B])
    expect(at(opened.id).cover).toEqual(RECT)
    expect(at(opened.id).bounds).toMatchObject({
      x: 1,
      y: 1,
      width: RECT.width,
      height: RECT.height,
    })
    expect(events.at(-1)).toEqual({ kind: 'opened', id: opened.id, url: URL_B })
  })

  test('falls back to 1280x800 when no tab was ever shown', () => {
    const { registry, at, creates } = setup()

    const opened = registry.openBackground({ sessionId: 's1', url: URL_B })

    expect(at(opened.id).cover).toMatchObject({ width: 1280, height: 800 })
    expect(creates).toEqual([{ id: opened.id, profileId: 'default' }])
  })

  test('uses the profile of the session tabs and keeps them', () => {
    const profileId = '11111111-2222-4333-8444-555555555555'
    const { registry, at, creates, released } = setup()
    registry.apply({ kind: 'show', id: 'pane:s1:tab-1', url: URL_A, rect: RECT, profileId })

    const opened = registry.openBackground({ sessionId: 's1', url: URL_B })

    expect(creates.at(-1)).toEqual({ id: opened.id, profileId })
    expect(released).toEqual([])
    expect(
      registry
        .tabsOf('s1')
        .map((tab) => tab.tabId)
        .sort(),
    ).toEqual(['tab-1', opened.tabId].sort())
    expect(at('pane:s1:tab-1').url).toBe(URL_A)
  })

  test('is reused without a reload when the operator opens it later', () => {
    const { registry, at, creates } = setup()
    const opened = registry.openBackground({ sessionId: 's1', url: URL_B })

    registry.apply({ kind: 'show', id: opened.id, url: URL_B, rect: RECT })

    expect(creates.map((made) => made.id)).toEqual([opened.id])
    expect(at(opened.id).loads).toEqual([URL_B])
    expect(at(opened.id).cover).toEqual({
      x: RECT.x,
      y: RECT.y,
      width: RECT.width,
      height: RECT.height,
    })
    expect(tabOf({ registry, tabId: opened.tabId }).presented).toBe(true)
  })

  test('is not reloaded when the page has already moved within the tab', () => {
    const { registry, at } = setup()
    const opened = registry.openBackground({ sessionId: 's1', url: URL_B })
    at(opened.id).url = URL_A

    registry.apply({ kind: 'show', id: opened.id, url: URL_A, rect: RECT })

    expect(at(opened.id).loads).toEqual([URL_B])
  })

  test('loads a url the tab is not on', () => {
    const { registry, at } = setup()
    const opened = registry.openBackground({ sessionId: 's1', url: URL_B })

    registry.apply({ kind: 'show', id: opened.id, url: URL_A, rect: RECT })

    expect(at(opened.id).loads).toEqual([URL_B, URL_A])
  })
})
