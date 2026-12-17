import { describe, expect, test } from 'bun:test'

import { TAB_ONE, harness } from './browser-fixture.js'
import { RECT } from './pane-fixture.js'

describe('a link that opens a new tab', () => {
  test('is named in the result of the action that followed it', async () => {
    let h
    const run = async () => {
      h.at(TAB_ONE).openHandler({ url: 'https://c.example/popup' }).createWindow({})
      return { ok: true, message: 'Clicked e4 (link "Docs").' }
    }
    h = harness({ run })

    const result = await h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'click', tabId: 'tab-1', ref: 'e4' },
    })
    const [popup] = h.registry
      .tabsOf('s1')
      .filter((tab) => tab.tabId !== 'tab-1' && tab.tabId !== 'tab-2')

    expect(popup).toBeDefined()
    expect(result.message).toBe(
      `Clicked e4 (link "Docs").\nThe link opened a new tab: ${popup?.tabId}. Use that tabId for the next actions.`,
    )
  })

  test('is followed without cancelling the action that opened it', async () => {
    const seen = {}
    let h
    const run = ({ signal }) => {
      seen.signal = signal
      const popup = openPopup(h)
      h.registry.apply({ kind: 'show', id: popup.id, url: popup.url, rect: RECT })
      return Promise.resolve({ ok: true, message: 'Clicked e4 (link "Docs").' })
    }
    h = harness({ run })

    const result = await h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'click', tabId: 'tab-1', ref: 'e4' },
    })
    const popup = popupOf(h)

    expect(seen.signal.aborted).toBe(false)
    expect(result).toEqual({
      ok: true,
      message: `Clicked e4 (link "Docs").\nThe link opened a new tab: ${popup.tabId}. Use that tabId for the next actions.`,
      tabId: 'tab-1',
      host: 'a.example',
    })
  })

  test('still answers with the popup when the action fails after the switch', async () => {
    let h
    const run = () => {
      const popup = openPopup(h)
      h.registry.apply({ kind: 'show', id: popup.id, url: popup.url, rect: RECT })
      return Promise.resolve({ ok: false, message: 'The browser action failed' })
    }
    h = harness({ run })

    const result = await h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'click', tabId: 'tab-1', ref: 'e4' },
    })
    const popup = popupOf(h)

    expect(result).toEqual({
      ok: true,
      message: `The link opened a new tab: ${popup.tabId}. Use that tabId for the next actions.`,
      tabId: 'tab-1',
      host: 'a.example',
    })
  })

  test('keeps the action running when another tab comes on screen instead', async () => {
    let finish = () => undefined
    const h = harness({
      run: () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, message: 'Done' })
        }),
    })
    const first = h.execute({
      sessionId: 's1',
      callId: 'c1',
      input: { action: 'click', tabId: 'tab-1', x: 10, y: 20 },
    })

    h.registry.apply({
      kind: 'show',
      id: 'pane:s1:tab-2',
      url: 'https://b.example/two',
      rect: RECT,
    })
    finish()

    expect(await first).toMatchObject({ ok: true, message: 'Done' })
    expect(h.events.some((event) => event.kind === 'hide' && event.id === TAB_ONE)).toBe(true)
  })
})

const popupOf = (h) => {
  const [popup] = h.registry
    .tabsOf('s1')
    .filter((tab) => tab.tabId !== 'tab-1' && tab.tabId !== 'tab-2')
  if (popup === undefined) throw new Error('expected a popup tab')
  return popup
}

const openPopup = (h) => {
  const url = 'https://c.example/popup'
  h.at(TAB_ONE).openHandler({ url }).createWindow({})
  return { ...popupOf(h), url }
}
