import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import {
  fakeContents,
  inputTypesOf,
  methodCallsOf,
  pointerOf,
  signInContents,
} from './browser-action-fixture.js'

const refOf = (message, pattern) => {
  const match = new RegExp(pattern).exec(message)
  return match?.[1]
}

const withRef = async (pattern) => {
  const fake = signInContents()
  const snapshot = await runBrowserAction({
    webContents: fake.contents,
    input: { action: 'snapshot' },
  })
  return { ...fake, ref: refOf(snapshot.message, pattern) }
}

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
    const { contents, state, ref } = await withRef('button "Sign in" @(e\\d+)')
    state.point = { x: 120, y: 240 }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref: `@${ref}` },
      onPointer: pointerOf(),
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe(`Clicked ${ref} (button "Sign in").\nNothing on the page changed.`)
    expect(state.inputs.at(-1)).toMatchObject({ x: 120, y: 240 })
  })

  test('aims again at the ref right before it presses, without scrolling twice', async () => {
    const { contents, state, ref } = await withRef('button "Sign in" @(e\\d+)')
    state.points = [
      { x: 120, y: 240 },
      { x: 120, y: 90 },
    ]
    const pointer = pointerOf()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref },
      onPointer: pointer,
    })
    expect(result.ok).toBe(true)
    expect(methodCallsOf(state, 'DOM.scrollIntoViewIfNeeded').length).toBe(1)
    expect(methodCallsOf(state, 'DOM.getContentQuads').length).toBe(2)
    expect(state.inputs).toEqual([
      { type: 'mouseMove', x: 120, y: 240 },
      { type: 'mouseMove', x: 120, y: 90 },
      { type: 'mouseDown', x: 120, y: 90, button: 'left', clickCount: 1 },
      { type: 'mouseUp', x: 120, y: 90, button: 'left', clickCount: 1 },
    ])
    expect(pointer.moves.at(-1)).toEqual({ phase: 'click', x: 120, y: 90 })
  })

  test('does not press when the ref is covered by the time it would', async () => {
    const { contents, state, ref } = await withRef('button "Sign in" @(e\\d+)')
    state.points = [
      { x: 120, y: 240 },
      { x: 120, y: 90 },
    ]
    state.hits = [{ target: true }, { backendNodeId: 777 }]
    state.overlaps = false
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref },
    })
    expect(result).toEqual({ ok: false, message: `Ref ${ref} is covered by another element` })
    expect(inputTypesOf(state)).toEqual(['mouseMove'])
  })

  test('reports a ref with no visible area', async () => {
    const { contents, state, ref } = await withRef('button "Sign in" @(e\\d+)')
    state.point = { error: 'no area' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'click', ref },
    })
    expect(result).toEqual({ ok: false, message: `Ref ${ref} has no visible area` })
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
