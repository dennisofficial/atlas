import { describe, expect, test } from 'bun:test'

import { TAB_ONE, TAB_TWO, call, click, harness, pending } from './browser-fixture.js'
import { RECT } from './pane-fixture.js'

describe('takeover and cancellation', () => {
  test('a takeover cancels the call, holds control and refuses new calls until returned', async () => {
    const seen = { signal: undefined }
    let hanging = true
    const run = ({ signal }) => {
      seen.signal = signal
      if (!hanging) return Promise.resolve({ ok: true, message: 'Done' })
      return new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve({ ok: false, message: 'Aborted' }))
      })
    }
    const h = harness({ run })
    const first = h.execute(click())

    expect(h.control.control({ id: TAB_ONE, human: true })).toEqual({ human: true })
    expect(seen.signal.aborted).toBe(true)
    expect(await first).toEqual({ ok: false, message: 'Browser control was taken over' })
    expect(h.events).toContainEqual({ id: TAB_ONE, kind: 'control', human: true })

    expect((await h.execute(call('c2'))).message).toBe('Browser control is taken over on this Mac')
    expect(h.control.control({ id: TAB_ONE })).toEqual({ human: true })
    h.registry.apply({ kind: 'show', id: TAB_TWO, url: 'https://b.example/two', rect: RECT })
    expect(h.control.control({ id: TAB_TWO })).toEqual({ human: true })
    expect(h.control.control({ id: TAB_TWO, human: false })).toEqual({ human: false })
    expect(h.control.control({ id: TAB_ONE })).toEqual({ human: false })
    expect(h.control.control({ id: 'pane:s1:missing' })).toBe(null)
    h.registry.apply({ kind: 'show', id: TAB_ONE, url: 'https://a.example/one', rect: RECT })
    hanging = false
    expect((await h.execute(call('c3'))).ok).toBe(true)
  })

  test('Escape on the controlled tab yields, a synthetic press on an idle tab does not', async () => {
    const { run, seen } = pending()
    const h = harness({ run })
    const first = h.execute(click())

    expect(h.control.key({ input: { type: 'keyDown', key: 'Escape' }, paneId: TAB_TWO })).toBe(
      false,
    )
    expect(h.control.key({ input: { type: 'keyDown', key: 'Escape' }, paneId: TAB_ONE })).toBe(true)
    expect(seen.signal.aborted).toBe(true)
    expect((await first).message).toBe('Browser control was taken over')
    expect(h.control.key({ input: { type: 'keyDown', key: 'Escape' }, paneId: TAB_ONE })).toBe(
      false,
    )
  })

  test('closing the controlled tab cancels the call and drops control', async () => {
    const { run, seen } = pending()
    const h = harness({ run })
    const first = h.execute(click())
    expect(h.control.control({ id: TAB_ONE, human: true })).toEqual({ human: true })

    h.registry.apply({ kind: 'close', id: TAB_ONE })
    expect(seen.signal.aborted).toBe(true)
    expect((await first).message).toBe('Browser control was taken over')
    expect(h.events).toContainEqual({ id: TAB_ONE, kind: 'control', human: false })
    expect(h.control.control({ id: TAB_ONE, human: false })).toBe(null)
  })

  test('presenting another tab keeps the call running and ends the overlay', async () => {
    const { run, seen } = pending()
    const h = harness({ run })
    const first = h.execute(click())

    h.registry.apply({ kind: 'show', id: TAB_TWO, url: 'https://b.example/two', rect: RECT })

    expect(seen.signal.aborted).toBe(false)
    h.registry.apply({ kind: 'close', id: TAB_TWO })
    expect(seen.signal.aborted).toBe(false)
    expect(h.events.some((event) => event.kind === 'hide' && event.id === TAB_ONE)).toBe(true)
    h.registry.apply({ kind: 'close', id: TAB_ONE })
    expect((await first).message).toBe('The browser tab closed')
  })

  test('hiding the presented tab keeps the call running and allows the next one', async () => {
    let release = () => undefined
    let calls = 0
    const h = harness({
      run: () => {
        calls += 1
        if (calls > 1) return Promise.resolve({ ok: true, message: 'Done' })
        return new Promise((resolve) => {
          release = () => resolve({ ok: true, message: 'Done' })
        })
      },
    })
    const first = h.execute(click())

    h.registry.apply({ kind: 'hide', id: TAB_ONE })
    release()
    expect((await first).ok).toBe(true)
    expect((await h.execute(call('c2'))).ok).toBe(true)
  })

  test('a takeover on one tab leaves another session call running', async () => {
    const releases = new Map()
    const runs = []
    const h = harness({
      run: ({ signal }) =>
        new Promise((resolve) => {
          runs.push(signal)
          signal.addEventListener('abort', () => resolve({ ok: false, message: 'Aborted' }))
          releases.set(signal, () => resolve({ ok: true, message: 'Done' }))
        }),
    })
    h.registry.apply({ kind: 'show', id: 'pane:s2:tab-1', url: 'https://d.example/d', rect: RECT })
    const mine = h.execute(click())
    const other = h.execute({
      sessionId: 's2',
      callId: 'c2',
      input: { action: 'click', tabId: 'tab-1', x: 1, y: 2 },
    })

    h.control.control({ id: TAB_ONE, human: true })

    expect(runs[0].aborted).toBe(true)
    expect(runs[1].aborted).toBe(false)
    releases.get(runs[1])()
    expect((await mine).message).toBe('Browser control was taken over')
    expect((await other).ok).toBe(true)
  })

  test('a takeover on one tab leaves another tab of the session drivable', async () => {
    const h = harness()
    h.control.control({ id: TAB_ONE, human: true })

    expect((await h.execute(click({ tabId: 'tab-2' }))).ok).toBe(true)
    expect((await h.execute(call('c2'))).message).toBe('Browser control is taken over on this Mac')
  })

  test('a takeover blocks opening in that session and not in another', async () => {
    const h = harness({ openTab: async () => ({ tabId: 'tab-9' }), openAppearMs: 5 })
    h.control.control({ id: TAB_ONE, human: true })
    const open = (sessionId, callId) => ({
      sessionId,
      callId,
      input: { action: 'open', url: 'https://c.example/new' },
    })

    expect((await h.execute(open('s1', 'c-open'))).message).toBe(
      'Browser control is taken over on this Mac',
    )
    expect((await h.execute(open('s2', 'c-open2'))).message).toBe('The new tab did not open')
  })

  test('closing the window cancels every running call', async () => {
    const runs = []
    const h = harness({
      run: ({ signal }) =>
        new Promise((resolve) => {
          runs.push(signal)
          signal.addEventListener('abort', () => resolve({ ok: false, message: 'Aborted' }))
        }),
    })
    h.registry.apply({ kind: 'show', id: 'pane:s2:tab-1', url: 'https://d.example/d', rect: RECT })
    const mine = h.execute(click())
    const other = h.execute({
      sessionId: 's2',
      callId: 'c2',
      input: { action: 'click', tabId: 'tab-1', x: 1, y: 2 },
    })

    h.control.close()

    expect((await mine).message).toBe('The Atlas window closed')
    expect((await other).message).toBe('The Atlas window closed')
  })

  test('an outside abort fails the call without a takeover', async () => {
    const { run } = pending()
    const h = harness({ run })
    const outer = new AbortController()
    const first = h.control.execute(click(), { signal: outer.signal })
    outer.abort()
    expect((await first).message).toBe('The browser action was cancelled')
    expect(h.control.control({ id: TAB_ONE })).toEqual({ human: false })
  })

  test('closing the window releases takeover', async () => {
    const h = harness()
    h.control.control({ id: TAB_ONE, human: true })
    h.control.close()
    expect(h.control.control({ id: TAB_ONE })).toEqual({ human: false })
  })
})
