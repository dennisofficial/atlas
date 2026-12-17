import { describe, expect, test } from 'bun:test'

import { call, harness } from './browser-fixture.js'
import { RECT } from './pane-fixture.js'

const NEW_TAB = 'pane:s1:tab-9'

const openRequest = (extra = {}) => ({
  sessionId: 's1',
  callId: 'c-open',
  input: { action: 'open', url: 'https://c.example/new', ...extra },
})

describe('opening a tab', () => {
  test('asks the renderer to open the tab, waits for the tab and reports the page', async () => {
    const asked = []
    let h
    h = harness({
      openTab: async (args) => {
        asked.push(args)
        queueMicrotask(() => {
          h.registry.apply({
            kind: 'show',
            id: NEW_TAB,
            url: 'https://c.example/new',
            rect: RECT,
          })
        })
        return { tabId: 'tab-9' }
      },
      run: async ({ webContents }) => {
        expect(webContents).toBe(h.at(NEW_TAB).contents)
        return { ok: true, message: 'Now on New — https://c.example/new' }
      },
    })

    const result = await h.execute(openRequest())

    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ sessionId: 's1', url: 'https://c.example/new' })
    expect(result).toEqual({
      ok: true,
      message: 'Now on New — https://c.example/new',
      tabId: 'tab-9',
      host: 'c.example',
    })
    expect(h.started).toEqual([{ tabId: 'tab-9', host: 'c.example' }])
    const mine = h.events.filter((event) => event.callId === 'c-open')
    expect(mine.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(mine[0]).toMatchObject({ id: NEW_TAB })
  })

  test('fails with the reason the renderer gave', async () => {
    const h = harness({ openTab: async () => ({ problem: 'The session is not on screen.' }) })

    expect((await h.execute(openRequest())).message).toBe('The session is not on screen.')
    expect(h.events).toEqual([])
  })

  test('fails when the new tab never appears', async () => {
    const h = harness({
      openTab: async () => ({ tabId: 'tab-9' }),
      openAppearMs: 5,
    })

    expect((await h.execute(openRequest())).message).toBe('The new tab did not open')
    expect(h.events).toEqual([])
  })

  test('works on a tab the app created in the background', async () => {
    let h
    h = harness({
      openTab: async ({ sessionId, url }) => h.registry.openBackground({ sessionId, url }),
      run: async () => ({ ok: true, message: 'Now on New — https://c.example/new' }),
    })

    const result = await h.execute(openRequest())

    expect(result.ok).toBe(true)
    expect(result.message).toBe('Now on New — https://c.example/new')
    expect(result.tabId).toBeDefined()
    const opened = h.registry.tabsOf('s1').filter((tab) => tab.tabId === result.tabId)
    expect(opened).toHaveLength(1)
    expect(opened[0].presented).toBe(false)
  })

  test('fails when the renderer answers and the call is aborted meanwhile', async () => {
    const outer = new AbortController()
    const h = harness({
      openTab: async () => {
        outer.abort()
        return { tabId: 'tab-9' }
      },
    })

    const result = await h.control.execute(openRequest(), { signal: outer.signal })

    expect(result.message).toBe('The browser action was cancelled')
  })

  test('needs an http or https url', async () => {
    const h = harness({ openTab: async () => ({ tabId: 'tab-9' }) })

    expect((await h.execute(openRequest({ url: 'file:///etc/passwd' }))).message).toBe(
      'Atlas can only open an http or https page',
    )
    expect((await h.execute({ ...openRequest(), input: { action: 'open' } })).message).toBe(
      'Atlas can only open an http or https page',
    )
    expect(h.events).toEqual([])
  })

  test('refuses an open while another action runs', async () => {
    let release = () => undefined
    const h = harness({
      openTab: async () => ({ tabId: 'tab-9' }),
      run: () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, message: 'Done' })
        }),
    })
    const first = h.execute(call('c2'))
    expect((await h.execute(openRequest())).message).toBe('Another browser action is running')
    release()
    expect((await first).ok).toBe(true)
  })

  test('says so when this build cannot open a tab', async () => {
    const h = harness()
    expect((await h.execute(openRequest())).message).toBe(
      'This Atlas build cannot open a browser tab',
    )
  })
})
