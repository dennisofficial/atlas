import { describe, expect, test } from 'bun:test'

import { RECT, layersWith, registryWith, windowWith } from './pane-fixture.js'

const ONE = 'pane:s1:tab-1'
const TWO = 'pane:s1:tab-2'
const OTHER = 'pane:s2:tab-1'

const presented = () => {
  const seen = []
  const made = registryWith(undefined, { onPresented: (id) => seen.push(id) })
  return { ...made, seen }
}

describe('the pane registry browser view', () => {
  test('lists the tabs of one session with host, title and the one on screen', () => {
    const { registry, at } = presented()
    registry.apply({ kind: 'show', id: ONE, url: 'https://mail.example/inbox', rect: RECT })
    registry.apply({ kind: 'show', id: TWO, url: 'https://docs.example/a?b=c', rect: RECT })
    registry.apply({ kind: 'show', id: OTHER, url: 'https://other.example/', rect: RECT })
    registry.apply({ kind: 'show', id: ONE, url: 'https://mail.example/inbox', rect: RECT })
    at(ONE).title = 'Inbox'
    at(TWO).title = 'Docs'

    expect(registry.tabsOf('s1')).toEqual([
      { id: ONE, tabId: 'tab-1', host: 'mail.example', title: 'Inbox', presented: true },
      { id: TWO, tabId: 'tab-2', host: 'docs.example', title: 'Docs', presented: false },
    ])
    expect(registry.tabsOf('s2').map((tab) => tab.id)).toEqual([OTHER])
    expect(registry.tabsOf('s3')).toEqual([])
  })

  test('resolves a target by session and tab and says whether it is on screen', () => {
    const { registry } = presented()
    registry.apply({ kind: 'show', id: ONE, url: 'https://a.example/', rect: RECT })
    registry.apply({ kind: 'show', id: TWO, url: 'https://b.example/', rect: RECT })

    expect(registry.targetOf({ sessionId: 's1', tabId: 'tab-2' })).toMatchObject({
      presented: true,
      current: true,
    })
    expect(registry.targetOf({ sessionId: 's1', tabId: 'tab-1' })).toMatchObject({
      presented: false,
      current: true,
    })
    expect(registry.targetOf({ sessionId: 's2', tabId: 'tab-2' })).toBe(undefined)
    expect(registry.targetOf({ sessionId: 's1', tabId: 'tab-9' })).toBe(undefined)
  })

  test('reports a presentation only when the shown tab changes', () => {
    const { registry, seen } = presented()
    registry.apply({ kind: 'show', id: ONE, url: 'https://a.example/', rect: RECT })
    registry.apply({ kind: 'show', id: ONE, url: 'https://a.example/next', rect: RECT })
    registry.apply({ kind: 'show', id: TWO, url: 'https://b.example/', rect: RECT })

    expect(seen).toEqual([ONE, TWO])
  })

  test('a pane id without a session prefix has no tab id to resolve', () => {
    const { registry } = presented()
    registry.apply({ kind: 'show', id: 'default', url: 'https://a.example/', rect: RECT })

    expect(registry.tabsOf('s1')).toEqual([])
    expect(registry.targetOf({ sessionId: 's1', tabId: 'default' })).toBe(undefined)
  })

  test('hiding the shown tab leaves nothing presented', () => {
    const { registry, seen } = presented()
    registry.apply({ kind: 'show', id: ONE, url: 'https://a.example/', rect: RECT })

    registry.apply({ kind: 'hide', id: ONE })

    expect(registry.tabsOf('s1')[0]?.presented).toBe(false)
    expect(registry.targetOf({ sessionId: 's1', tabId: 'tab-1' })).toMatchObject({
      presented: false,
      current: true,
    })
    expect(seen).toEqual([ONE, undefined])
  })

  test('detaching and destroying the window report that nothing is presented', () => {
    const { registry, seen } = presented()
    registry.apply({ kind: 'show', id: ONE, url: 'https://a.example/', rect: RECT })
    registry.apply({ kind: 'show', id: TWO, url: 'https://b.example/', rect: RECT })
    registry.attach({ win: windowWith(), layers: layersWith() })

    registry.detach()
    expect(seen).toEqual([ONE, TWO, undefined])
    expect(registry.tabsOf('s1').filter((tab) => tab.presented)).toEqual([])

    registry.attach({ win: windowWith(), layers: layersWith() })
    registry.apply({ kind: 'show', id: TWO, url: 'https://b.example/', rect: RECT })
    registry.destroy()
    expect(seen.at(-1)).toBe(undefined)
  })
})
