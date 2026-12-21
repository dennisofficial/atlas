import { describe, expect, test } from 'bun:test'

import { TAB_ONE, TAB_TWO, call, click, harness } from './browser-fixture.js'
import { RECT } from './pane-fixture.js'

describe('browser tabs', () => {
  test('lists the session tabs and marks the one on screen', async () => {
    const h = harness()
    const result = await h.execute({ sessionId: 's1', callId: 'c1', input: { action: 'tabs' } })

    expect(result.ok).toBe(true)
    expect(result.tabId).toBe('tab-1')
    expect(result.host).toBe('a.example')
    expect(result.message).toContain('tab-1 a.example (on screen)')
    expect(result.message).toContain('tab-2 b.example')
    expect(h.events).toEqual([])
  })

  test('answers with no tabs when the session has none, and reads a page with no host', async () => {
    const h = harness()
    const missing = await h.execute({ sessionId: 's9', callId: 'c1', input: { action: 'tabs' } })
    expect(missing).toEqual({
      ok: true,
      message: 'No browser tab is open for this session. Use open with a url to open one.',
    })

    h.at(TAB_ONE).url = 'data:text/html,hi'
    const odd = await h.execute({ sessionId: 's1', callId: 'c2', input: { action: 'tabs' } })
    expect(odd.message).toContain('a page (on screen)')
  })
})

describe('browser actions', () => {
  test('runs against the presented tab and reports its host', async () => {
    const h = harness()
    const result = await h.execute(click())

    expect(result).toEqual({ ok: true, message: 'Done', tabId: 'tab-1', host: 'a.example' })
    expect(h.calls[0].input).toEqual({ action: 'click', tabId: 'tab-1', x: 10, y: 20 })
    expect(h.calls[0].webContents).toBe(h.at(TAB_ONE).contents)
    expect(h.started).toEqual([{ tabId: 'tab-1', host: 'a.example' }])
    expect(h.events.map((event) => event.kind)).toEqual(['start', 'end'])
  })

  test('drives a tab that is not on screen, without drawing the pointer', async () => {
    const seen = {}
    const h = harness({
      run: async (args) => {
        seen.onPointer = args.onPointer
        seen.animate = args.animate
        return { ok: true, message: 'Done' }
      },
    })
    const result = await h.execute(click({ tabId: 'tab-2' }))

    expect(result).toEqual({ ok: true, message: 'Done', tabId: 'tab-2', host: 'b.example' })
    expect(h.calls).toEqual([])
    expect(seen.onPointer).toBeUndefined()
    expect(seen.animate).toBe(false)
    expect(h.events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(h.started).toEqual([{ tabId: 'tab-2', host: 'b.example' }])
  })

  test('announces the pointer on the tab that is on screen', async () => {
    const seen = {}
    const h = harness({
      run: async (args) => {
        seen.onPointer = args.onPointer
        seen.animate = args.animate
        return { ok: true, message: 'Done' }
      },
    })
    await h.execute(click())

    expect(typeof seen.onPointer).toBe('function')
    expect(seen.animate).toBe(true)
  })

  test('refuses an unknown tab, an unknown session and malformed input', async () => {
    const h = harness()
    expect(
      (await h.execute(call('r1', { input: { action: 'click', tabId: 'tab-9', x: 1, y: 2 } })))
        .message,
    ).toBe('That browser tab is not open. Open tabs: tab-1 a.example (on screen); tab-2 b.example')
    expect((await h.execute(call('r2', { sessionId: 's9' }))).message).toBe(
      'That browser tab is not open. No browser tab is open for this session. Use open with a url to open one.',
    )
    expect(
      (await h.execute(call('r3', { input: { action: 'script', tabId: 'tab-1' } }))).message,
    ).toBe('That browser action is not supported')
    expect((await h.execute(call('r4', { input: { action: 'click' } }))).message).toBe(
      'Choose a browser tab first',
    )
    expect(
      (
        await h.execute({
          ...call('r5'),
          input: { action: 'navigate', tabId: 'tab-1', url: 'file:///etc/passwd' },
        })
      ).message,
    ).toBe('Atlas can only open an http or https page')
    expect(h.calls).toEqual([])
  })

  test('refuses to drive a page that is not on the web', async () => {
    const h = harness()
    h.at(TAB_ONE).url = 'file:///etc/passwd'
    expect((await h.execute(click())).message).toBe('Atlas only controls http and https pages')
    expect(h.calls).toEqual([])
  })

  test('scales pointer activity by the page zoom for the overlay', async () => {
    const h = harness({
      run: async ({ onPointer }) => {
        onPointer({ phase: 'move', x: 5, y: 6 })
        onPointer({ phase: 'click', x: 7, y: 8 })
        return { ok: true, message: 'Clicked' }
      },
    })
    h.at(TAB_ONE).contents.getZoomFactor = () => 2

    await h.execute(click())
    expect(h.events).toEqual([
      { id: TAB_ONE, kind: 'start', human: false, callId: 'c1' },
      { id: TAB_ONE, kind: 'move', x: 10, y: 12, human: false, callId: 'c1' },
      { id: TAB_ONE, kind: 'click', x: 14, y: 16, human: false, callId: 'c1' },
      { id: TAB_ONE, kind: 'end', human: false, callId: 'c1' },
    ])
  })

  test('reports the host of the page after a navigation', async () => {
    const h = harness({
      run: async () => {
        h.at(TAB_ONE).url = 'https://b.example/after'
        return { ok: true, message: 'Navigated' }
      },
    })
    expect(
      await h.execute({
        ...click(),
        input: { action: 'navigate', tabId: 'tab-1', url: 'https://b.example/after' },
      }),
    ).toMatchObject({ ok: true, host: 'b.example' })
  })

  test('passes a screenshot through and keeps failures to the message', async () => {
    const passing = harness({ run: async () => ({ ok: true, message: 'Shot', jpeg: 'QUJD' }) })
    expect(
      await passing.execute({ ...click(), input: { action: 'screenshot', tabId: 'tab-1' } }),
    ).toEqual({ ok: true, message: 'Shot', tabId: 'tab-1', host: 'a.example', jpeg: 'QUJD' })

    const failing = harness({ run: async () => ({ ok: false, message: 'No such tool' }) })
    expect(
      await failing.execute({ ...click(), input: { action: 'inspect', tabId: 'tab-1' } }),
    ).toEqual({ ok: false, message: 'No such tool' })
  })

  test('turns a throwing executor into a typed failure', async () => {
    const h = harness({
      run: async () => {
        throw new Error('boom')
      },
    })
    expect((await h.execute(click())).ok).toBe(false)
    expect(h.events.at(-1)).toMatchObject({ kind: 'end' })
  })

  test('answers a call id once, even from another channel', async () => {
    const h = harness()
    expect((await h.execute(click())).ok).toBe(true)
    expect((await h.execute(click())).message).toBe('That browser call was already answered')
    expect((await h.execute({ ...click(), callId: '' })).message).toBe('Invalid browser request')
    expect(h.calls).toHaveLength(1)
  })

  test('a failing activity sink does not wedge the next call', async () => {
    const h = harness({
      send: () => {
        throw new Error('renderer gone')
      },
    })
    expect((await h.execute(click())).ok).toBe(true)
    expect((await h.execute(call('c2'))).ok).toBe(true)
  })

  test('a failing start callback does not wedge the bridge', async () => {
    const h = harness()
    const failed = await h.control.execute(click(), {
      onStarted: () => {
        throw new Error('the caller went away')
      },
    })
    expect(failed).toEqual({ ok: false, message: 'The browser action was cancelled' })
    expect((await h.execute(call('c2'))).ok).toBe(true)
  })

  test('runs one action at a time per session, and two sessions at once', async () => {
    const releases = []
    const h = harness({
      run: () =>
        new Promise((resolve) => {
          releases.push(() => resolve({ ok: true, message: 'Late' }))
        }),
    })
    h.registry.apply({ kind: 'show', id: 'pane:s2:tab-1', url: 'https://d.example/d', rect: RECT })
    const first = h.execute(click())
    expect((await h.execute(call('c2'))).message).toBe('Another browser action is running')
    const other = h.execute({
      sessionId: 's2',
      callId: 'c3',
      input: { action: 'click', tabId: 'tab-1', x: 1, y: 2 },
    })
    expect(releases).toHaveLength(2)
    for (const release of releases) release()
    expect((await first).ok).toBe(true)
    expect((await other).ok).toBe(true)
  })

  test('turns background throttling off on a hidden tab and restores it', async () => {
    const h = harness()
    await h.execute(click({ tabId: 'tab-2' }))

    expect(h.at(TAB_TWO).throttles).toEqual([false, true])
    expect(h.at(TAB_ONE).throttles).toEqual([])
  })
})
