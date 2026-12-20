import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, inputTypesOf, pointerOf } from './browser-action-fixture.js'

describe('navigate', () => {
  test('loads an HTTP URL and reports the page it landed on', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'navigate', url: 'https://stripe.com/dashboard' },
    })
    expect(result.ok).toBe(true)
    expect(result.host).toBe('stripe.com')
    expect(result.message).toBe(
      'Now on Fixture — https://stripe.com/dashboard\n(no readable content)',
    )
    expect(state.loads).toEqual(['https://stripe.com/dashboard'])
  })

  test('rejects non-HTTP URLs without loading', async () => {
    const { contents, state } = fakeContents()
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'not a url', '']) {
      const result = await runBrowserAction({
        webContents: contents,
        input: { action: 'navigate', url },
      })
      expect(result.ok).toBe(false)
    }
    expect(state.loads).toEqual([])
  })

  test('reports a failed load', async () => {
    const { contents, state } = fakeContents()
    state.loadError = 'ERR_NAME_NOT_RESOLVED'
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'navigate', url: 'https://missing.invalid' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be loaded' })
  })
})

describe('click and hover', () => {
  test('moves, pulses and clicks at CSS coordinates scaled by zoom', async () => {
    const { contents, state } = fakeContents({ zoom: 2 })
    const pointer = pointerOf()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 10, y: 20 },
      onPointer: pointer,
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Clicked 10, 20.\nNothing on the page changed.')
    expect(pointer.moves).toEqual([
      { phase: 'move', x: 10, y: 20 },
      { phase: 'click', x: 10, y: 20 },
    ])
    expect(state.inputs).toEqual([
      { type: 'mouseMove', x: 20, y: 40 },
      { type: 'mouseDown', x: 20, y: 40, button: 'left', clickCount: 1 },
      { type: 'mouseUp', x: 20, y: 40, button: 'left', clickCount: 1 },
    ])
  })

  test('clicks a ref at its resolved point', async () => {
    const { contents, state } = fakeContents()
    state.point = { x: 120, y: 240, describe: 'button "Sign in"' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref: '@e7' },
      onPointer: pointerOf(),
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Clicked e7 (button "Sign in").\nNothing on the page changed.')
    expect(state.inputs.at(-1)).toMatchObject({ x: 120, y: 240 })
  })

  test('aims again at the ref right before it presses, without scrolling the page back', async () => {
    const { contents, state } = fakeContents()
    const points = [
      { x: 120, y: 240, describe: 'button "Sign in"' },
      { x: 120, y: 90, describe: 'button "Sign in"' },
    ]
    state.points = points
    const pointer = pointerOf()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref: 'e7' },
      onPointer: pointer,
    })
    expect(result.ok).toBe(true)
    expect(state.worldCalls.filter((call) => call.name === 'resolvePoint')).toEqual([
      { name: 'resolvePoint', args: [{ ref: 'e7', keepScroll: false }] },
      { name: 'resolvePoint', args: [{ ref: 'e7', keepScroll: true }] },
    ])
    expect(state.inputs).toEqual([
      { type: 'mouseMove', x: 120, y: 240 },
      { type: 'mouseMove', x: 120, y: 90 },
      { type: 'mouseDown', x: 120, y: 90, button: 'left', clickCount: 1 },
      { type: 'mouseUp', x: 120, y: 90, button: 'left', clickCount: 1 },
    ])
    expect(pointer.moves.at(-1)).toEqual({ phase: 'click', x: 120, y: 90 })
  })

  test('does not press when the ref is covered by the time it would', async () => {
    const { contents, state } = fakeContents()
    const points = [
      { x: 120, y: 240, describe: 'button "Sign in"' },
      { error: 'Ref e7 is covered by another element' },
    ]
    state.points = points
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref: 'e7' },
    })
    expect(result).toEqual({ ok: false, message: 'Ref e7 is covered by another element' })
    expect(inputTypesOf(state)).toEqual(['mouseMove'])
  })

  test('reports a ref that cannot be clicked', async () => {
    const { contents, state } = fakeContents()
    state.point = { error: 'Ref e7 is covered by another element' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref: 'e7' },
    })
    expect(result).toEqual({ ok: false, message: 'Ref e7 is covered by another element' })
    expect(state.inputs).toEqual([])
  })

  test('rejects a point outside the viewport', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 600 } })
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 800, y: 10 },
    })
    expect(result).toEqual({ ok: false, message: 'The position is outside the page viewport' })
    expect(state.inputs).toEqual([])
  })

  test('rejects a missing position', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'click' } })
    expect(result).toEqual({ ok: false, message: 'A position on the page is required' })
  })

  test('hover moves without pressing and does not read the page again', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'hover', x: 50, y: 60 },
    })
    expect(result.message).toBe('Moved to 50, 60.')
    expect(inputTypesOf(state)).toEqual(['mouseMove'])
    expect(state.snapshots).toBe(0)
  })

  test('keeps working when the pointer callback throws', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', x: 5, y: 5 },
      onPointer: () => {
        throw new Error('pointer failed')
      },
    })
    expect(result.ok).toBe(true)
    expect(inputTypesOf(state)).toEqual(['mouseMove', 'mouseDown', 'mouseUp'])
  })
})
