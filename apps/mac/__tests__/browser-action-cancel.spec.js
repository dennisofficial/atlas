import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import {
  fakeContents,
  fakeImage,
  inputTypesOf,
  navigateNow,
  pointerOf,
  signInContents,
} from './browser-action-fixture.js'

const abortSoon = (controller) => setTimeout(() => controller.abort(), 5)

describe('cancellation', () => {
  test('does nothing when the signal is already aborted', async () => {
    const { contents, state } = fakeContents()
    const controller = new AbortController()
    controller.abort()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
      signal: controller.signal,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
    expect(state.worldCodes).toEqual([])
    expect(state.inputs).toEqual([])
  })

  test('stops a click during the move lead before any real input', async () => {
    const { contents, state } = fakeContents()
    const controller = new AbortController()
    const pointer = pointerOf()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
      signal: controller.signal,
      onPointer: (event) => {
        pointer(event)
        if (event.phase === 'move') controller.abort()
      },
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
    expect(pointer.moves.map((move) => move.phase)).toEqual(['move'])
    expect(state.inputs).toEqual([])
  })

  test('stops a hover before the pointer moves', async () => {
    const { contents, state } = fakeContents()
    const controller = new AbortController()
    abortSoon(controller)
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'hover', x: 10, y: 10 },
      signal: controller.signal,
    })
    expect(result.ok).toBe(false)
    expect(state.inputs).toEqual([])
  })

  test('stops a hover before the pointer moves when the size read never answers', async () => {
    const { contents, state } = fakeContents()
    state.world = (call) => (call.name === 'readViewport' ? new Promise(() => undefined) : null)
    const controller = new AbortController()
    abortSoon(controller)
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'hover', x: 10, y: 10 },
      signal: controller.signal,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
    expect(state.inputs).toEqual([])
  })

  test('stops a scroll before the wheel turns', async () => {
    const { contents, state } = fakeContents()
    const controller = new AbortController()
    abortSoon(controller)
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'scroll', deltaY: 100 },
      signal: controller.signal,
    })
    expect(result.ok).toBe(false)
    expect(inputTypesOf(state)).not.toContain('mouseWheel')
  })

  test('cancels a navigation that has not finished loading', async () => {
    const { contents, state } = fakeContents()
    state.holdLoad = true
    let stopped = false
    contents.stop = () => {
      stopped = true
    }
    const controller = new AbortController()
    abortSoon(controller)
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'navigate', url: 'https://example.com/slow' },
      signal: controller.signal,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
    expect(state.loads).toEqual(['https://example.com/slow'])
    expect(stopped).toBe(true)
  })

  test('does not stop a later manual navigation', async () => {
    const { contents, state } = fakeContents()
    state.holdLoad = true
    let stopped = false
    contents.stop = () => {
      stopped = true
    }
    const controller = new AbortController()
    const result = runBrowserAction({
      webContents: contents,
      input: { action: 'navigate', url: 'https://example.com/slow' },
      signal: controller.signal,
    })
    for (const handler of state.handlers['did-start-navigation'] ?? [])
      handler({ isMainFrame: true, isSameDocument: false, url: 'https://example.com/manual' })
    controller.abort()
    expect((await result).ok).toBe(false)
    expect(stopped).toBe(false)
  })

  test('does not claim a successful insertion before Chromium accepts it', async () => {
    const { contents, state } = fakeContents()
    const insert = Promise.withResolvers()
    state.cdp = ({ method }) => (method === 'Input.insertText' ? insert.promise : {})
    const result = runBrowserAction({
      webContents: contents,
      input: { action: 'type', text: 'hello' },
    })
    insert.promise.catch(() => undefined)
    insert.reject(new Error('tab closed'))
    expect((await result).ok).toBe(false)
  })

  test('drops a screenshot taken after cancellation', async () => {
    const { contents, state } = fakeContents()
    const controller = new AbortController()
    state.capture = async () => {
      controller.abort()
      return fakeImage().image
    }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
      signal: controller.signal,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
  })
})

describe('target stability', () => {
  test('stops a click when the page navigates during the lead', async () => {
    const { contents, state } = fakeContents()
    const pointer = pointerOf()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
      onPointer: (event) => {
        pointer(event)
        if (event.phase === 'move') navigateNow({ state })
      },
    })
    expect(result).toEqual({ ok: false, message: 'The page navigated before the action ran' })
    expect(state.inputs).toEqual([])
  })

  test('stops a click when the tab is destroyed during the lead', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 10 },
      onPointer: (event) => {
        if (event.phase === 'move') state.destroyed = true
      },
    })
    expect(result).toEqual({ ok: false, message: 'The browser tab is no longer available' })
  })

  test('releases its navigation listener after success', async () => {
    const { contents, state } = fakeContents()
    await runBrowserAction({ webContents: contents, input: { action: 'click', x: 5, y: 5 } })
    expect(state.handlers['did-start-navigation'] ?? []).toEqual([])
  })

  test('releases its navigation listener after failure', async () => {
    const { contents, state } = fakeContents({ size: { width: 10, height: 10 } })
    await runBrowserAction({ webContents: contents, input: { action: 'hover', x: 50, y: 50 } })
    expect(state.handlers['did-start-navigation'] ?? []).toEqual([])
  })

  test('keeps the click result when the page navigates afterwards', async () => {
    const { contents, state } = fakeContents({ url: 'https://example.com/next' })
    state.navigateOn = 'main'
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 5, y: 5 },
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('Now on Fixture — https://example.com/next')
  })
})

describe('a page answer that never arrives', () => {
  const hanging = (state, method) => (call) =>
    call.method === method
      ? new Promise(() => undefined)
      : call.method === 'Page.getFrameTree'
        ? { frameTree: { frame: { id: 'F1', loaderId: 'L1', url: state.url } } }
        : {}

  test('settles a page read on abort without reporting success', async () => {
    const fake = signInContents()
    fake.state.cdp = hanging(fake.state, 'Accessibility.getFullAXTree')
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 30)
    const startedAt = Date.now()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot' },
      signal: controller.signal,
      animate: false,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
    expect(Date.now() - startedAt).toBeLessThan(1000)
  })

  test('settles an eval on abort', async () => {
    const fake = signInContents()
    fake.state.cdp = hanging(fake.state, 'Runtime.evaluate')
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 30)
    const startedAt = Date.now()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'eval', script: 'new Promise(() => {})' },
      signal: controller.signal,
      animate: false,
    })
    expect(result).toEqual({ ok: false, message: 'Cancelled' })
    expect(Date.now() - startedAt).toBeLessThan(1000)
  })
})
