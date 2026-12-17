import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import {
  fakeContents,
  fakeImage,
  inputTypesOf,
  navigateNow,
  pointerOf,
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
    expect(state.scripts).toEqual([])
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
    state.handlers['did-start-navigation']?.({
      isMainFrame: true,
      url: 'https://example.com/manual',
    })
    controller.abort()
    expect((await result).ok).toBe(false)
    expect(stopped).toBe(false)
  })

  test('does not claim a successful insertion before Chromium accepts it', async () => {
    const { contents } = fakeContents()
    const insert = Promise.withResolvers()
    contents.insertText = () => insert.promise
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

  test('drops an inspect that raced a navigation', async () => {
    const { contents, state } = fakeContents({ inspect: { text: 'old page', targets: [] } })
    state.execute = () => {
      navigateNow({ state })
      return state.inspect
    }
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result).toEqual({ ok: false, message: 'The page navigated before the action ran' })
  })

  test('releases its navigation listener after success', async () => {
    const { contents, state } = fakeContents()
    await runBrowserAction({ webContents: contents, input: { action: 'click', x: 5, y: 5 } })
    expect(state.handlers['did-start-navigation']).toBeUndefined()
  })

  test('releases its navigation listener after failure', async () => {
    const { contents, state } = fakeContents({ size: { width: 10, height: 10 } })
    await runBrowserAction({ webContents: contents, input: { action: 'hover', x: 50, y: 50 } })
    expect(state.handlers['did-start-navigation']).toBeUndefined()
  })
})
