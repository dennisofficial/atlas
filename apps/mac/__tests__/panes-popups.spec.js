import { describe, expect, test } from 'bun:test'

import { registryWith, RECT, URL_A, URL_B } from './pane-fixture.js'

const OPENER = 'pane:s1:tab-1'

describe('createPaneRegistry adopts popups', () => {
  test('opens a popup as a session-qualified tab only when its callback creates the page', () => {
    const events = []
    const { registry, at, created } = registryWith(undefined, {
      emit: (event) => events.push(event),
    })
    registry.apply({ kind: 'show', id: OPENER, url: URL_A, rect: RECT })
    const opened = at(OPENER).openHandler({ url: URL_B, frameName: '', features: '' })
    expect(opened.action).toBe('allow')
    expect(created).toEqual([])
    const contents = opened.createWindow({ webPreferences: { sandbox: false } })
    expect(created).toHaveLength(1)
    const [popupId] = created
    expect(popupId).toStartWith('pane:s1:tab-')
    expect(contents).toBe(at(popupId).contents)
    expect(events.filter((event) => event.kind === 'popup' || event.id === popupId)).toEqual([
      { kind: 'popup', id: popupId, openerId: OPENER, url: URL_B },
      {
        kind: 'state',
        id: popupId,
        url: '',
        title: '',
        favicon: null,
        loading: false,
        canGoBack: false,
        canGoForward: false,
        history: { entries: [], index: 0 },
        error: null,
        crashed: false,
      },
    ])
    expect(registry.size()).toBe(2)
  })

  test('hands the negotiated options to the page it adopts', () => {
    const { registry, at, popups } = registryWith()
    registry.apply({ kind: 'show', id: OPENER, url: URL_A, rect: RECT })
    const options = { webPreferences: { sandbox: false }, frame: false }
    at(OPENER).openHandler({ url: URL_B, frameName: '', features: '' }).createWindow(options)
    expect(popups).toEqual([{ id: popups[0].id, options, profileId: 'default' }])
  })

  test('lets the runtime load the popup itself rather than loading the address again', () => {
    const { registry, at, created } = registryWith()
    registry.apply({ kind: 'show', id: OPENER, url: URL_A, rect: RECT })
    at(OPENER).openHandler({ url: URL_B, frameName: '', features: '' }).createWindow()
    const [popupId] = created
    expect(at(popupId).loads).toEqual([])
    registry.apply({ kind: 'show', id: popupId, url: URL_B, rect: RECT })
    expect(at(popupId).loads).toEqual([])
    expect(at(popupId).visible).toBe(true)
  })

  test('never reloads the blank document a page scripted before it was presented', () => {
    const { registry, at, created } = registryWith()
    registry.apply({ kind: 'show', id: OPENER, url: URL_A, rect: RECT })
    at(OPENER).openHandler({ url: 'about:blank', frameName: '', features: '' }).createWindow()
    const [popupId] = created
    at(popupId).url = 'about:blank'
    registry.apply({ kind: 'show', id: popupId, url: 'about:blank', rect: RECT })
    at(popupId).handlers['did-stop-loading']()
    expect(at(popupId).loads).toEqual([])
  })

  test('keeps the popup in the session of an opener whose id holds a colon', () => {
    const { registry, at, created, released } = registryWith()
    registry.apply({ kind: 'show', id: 'pane:s:1:tab-1', url: URL_A, rect: RECT })
    at('pane:s:1:tab-1').openHandler({ url: URL_B, frameName: '', features: '' }).createWindow()
    expect(created[0]).toStartWith('pane:s:1:tab-')
    expect(registry.apply({ kind: 'closeSession', sessionId: 's:1' })).toBe(true)
    expect(released).toEqual(['pane:s:1:tab-1', created[0]])
  })

  test('keeps the opener alive so the popup keeps its scripting partner', () => {
    const { registry, at, created } = registryWith()
    registry.apply({ kind: 'show', id: OPENER, url: URL_A, rect: RECT })
    at(OPENER).openHandler({ url: 'about:blank', frameName: '', features: '' }).createWindow()
    expect(created).toHaveLength(1)
    expect(registry.has(OPENER)).toBe(true)
  })

  test('refuses a scheme the browser cannot show', () => {
    const { registry, at, created } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    const opened = at('a').openHandler({
      url: 'mailto:hi@example.com',
      frameName: '',
      features: '',
    })
    expect(opened).toEqual({ action: 'deny' })
    expect(created).toEqual([])
  })
})
