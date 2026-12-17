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

  test('presenting another tab cancels the call and ends the overlay', async () => {
    const { run, seen } = pending()
    const h = harness({ run })
    const first = h.execute(click())

    h.registry.apply({ kind: 'show', id: TAB_TWO, url: 'https://b.example/two', rect: RECT })
    expect(seen.signal.aborted).toBe(true)
    expect((await first).message).toBe('That browser tab is not the one on screen')
    expect(h.events.some((event) => event.kind === 'end' && event.id === TAB_ONE)).toBe(true)
  })

  test('hiding the presented tab cancels the call and refuses the next one', async () => {
    const { run, seen } = pending()
    const h = harness({ run })
    const first = h.execute(click())

    h.registry.apply({ kind: 'hide', id: TAB_ONE })
    expect(seen.signal.aborted).toBe(true)
    expect((await first).message).toBe('That browser tab is not the one on screen')
    expect((await h.execute(call('c2'))).message).toBe('That browser tab is not the one on screen')
    expect(h.calls).toEqual([])
  })

  test('hiding the window cancels the call and refuses the next one', async () => {
    const { run, seen } = pending()
    const h = harness({ run })
    const first = h.execute(click())

    h.control.setVisible(false)
    expect(seen.signal.aborted).toBe(true)
    expect((await first).message).toBe('The Atlas window is not visible')
    expect((await h.execute(call('c2'))).message).toBe('The Atlas window is not visible')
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
