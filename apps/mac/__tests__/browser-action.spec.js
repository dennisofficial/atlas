import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, fakeImage, inputTypesOf, pointerOf } from './browser-action-fixture.js'

describe('inspect', () => {
  test('returns page text and target centers', async () => {
    const { contents } = fakeContents({
      inspect: {
        text: 'Welcome back',
        targets: [
          { tag: 'button', label: 'Sign in', x: 120, y: 240 },
          { tag: 'input', label: 'Email', x: 100, y: 300 },
        ],
      },
    })
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result.ok).toBe(true)
    expect(result.host).toBe('example.com')
    expect(result.message).toContain('Welcome back')
    expect(result.message).toContain('1. button "Sign in" at 120, 240')
    expect(result.message).toContain('2. input "Email" at 100, 300')
  })

  test('reports an empty page', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result.message).toContain('(empty)')
    expect(result.message).toContain('(none)')
  })

  test('rejects malformed page data', async () => {
    const { contents, state } = fakeContents()
    state.execute = () => 'not-an-object'
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result).toEqual({ ok: false, message: 'The page could not be inspected' })
  })

  test('reports a page that cannot run the inspector', async () => {
    const { contents, state } = fakeContents()
    state.execute = () => {
      throw new Error('Script failed to execute')
    }
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result).toEqual({ ok: false, message: 'The page could not be inspected' })
  })
})

describe('screenshot', () => {
  test('returns a JPEG resized to the CSS viewport', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 450 } })
    const shot = fakeImage({ width: 1600, height: 900 })
    state.capture = async () => shot.image
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Captured 800x450 viewport')
    expect(shot.state.resized).toEqual({ width: 800, height: 450 })
    expect(shot.state.quality).toBe(80)
    expect(result.jpeg).toBe(Buffer.from('jpeg-bytes').toString('base64'))
  })

  test('keeps a capture already at CSS size', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 600 } })
    const shot = fakeImage({ width: 800, height: 600 })
    state.capture = async () => shot.image
    await runBrowserAction({ webContents: contents, input: { action: 'screenshot' } })
    expect(shot.state.resized).toBeUndefined()
  })

  test('rejects a capture too large for the Mac link instead of disconnecting it', async () => {
    const { contents, state } = fakeContents({ size: { width: 1600, height: 1200 } })
    const { image } = fakeImage()
    image.toJPEG = () => Buffer.alloc(7 * 1024 * 1024)
    state.capture = async () => image
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(false)
    expect(result.jpeg).toBeUndefined()
  })

  test('reports an empty capture', async () => {
    const { contents, state } = fakeContents()
    state.capture = async () => ({
      isEmpty: () => true,
      getSize: () => ({ width: 0, height: 0 }),
    })
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be captured' })
  })

  test('reports a failed capture', async () => {
    const { contents, state } = fakeContents()
    state.capture = async () => {
      throw new Error('capture failed')
    }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result).toEqual({ ok: false, message: 'The page could not be captured' })
  })
})

describe('navigate', () => {
  test('loads an HTTP URL and returns a bare host', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'navigate', url: 'https://stripe.com/dashboard?token=secret' },
    })
    expect(result).toEqual({ ok: true, message: 'Page loaded', host: 'stripe.com' })
    expect(state.loads).toEqual(['https://stripe.com/dashboard?token=secret'])
    expect(result.message).not.toContain('secret')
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
    expect(result.message).toBe('Clicked 10, 20')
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

  test('hover moves without pressing', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'hover', x: 50, y: 60 },
    })
    expect(result.ok).toBe(true)
    expect(inputTypesOf(state)).toEqual(['mouseMove'])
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

describe('type and press', () => {
  test('focuses the page and inserts text', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'type', text: 'hello world' },
    })
    expect(result).toEqual({ ok: true, message: 'Typed 11 characters', host: 'example.com' })
    expect(state.focused).toBe(1)
    expect(state.typed).toEqual(['hello world'])
  })

  test('rejects empty text', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'type', text: '' },
    })
    expect(result.ok).toBe(false)
  })

  test('presses a named key', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'press', key: 'Enter' },
    })
    expect(result).toEqual({ ok: true, message: 'Pressed Enter', host: 'example.com' })
    expect(state.inputs).toEqual([
      { type: 'keyDown', keyCode: 'Enter' },
      { type: 'char', keyCode: '\r' },
      { type: 'keyUp', keyCode: 'Enter' },
    ])
  })

  test('maps arrow names to Electron key codes', async () => {
    const { contents, state } = fakeContents()
    await runBrowserAction({ webContents: contents, input: { action: 'press', key: 'ArrowDown' } })
    expect(state.inputs[0]).toEqual({ type: 'keyDown', keyCode: 'Down' })
  })

  test('rejects an unsupported key', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'press', key: 'F13' },
    })
    expect(result).toEqual({ ok: false, message: 'That key is not supported' })
  })
})

describe('scroll', () => {
  test('scrolls down and right from the viewport center', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 600 } })
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'scroll', deltaX: 0, deltaY: 240 },
    })
    expect(result).toEqual({ ok: true, message: 'Scrolled 0, 240', host: 'example.com' })
    expect(state.inputs.at(-1)).toEqual({
      type: 'mouseWheel',
      x: 400,
      y: 300,
      deltaX: 0,
      deltaY: -240,
      canScroll: true,
    })
  })

  test('scrolls at an explicit point', async () => {
    const { contents, state } = fakeContents({ zoom: 0.5 })
    await runBrowserAction({
      webContents: contents,
      input: { action: 'scroll', x: 100, y: 120, deltaY: -50 },
    })
    expect(state.inputs.at(-1)).toMatchObject({ x: 50, y: 60, deltaY: 25 })
  })

  test('rejects a zero scroll', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'scroll', deltaX: 0, deltaY: 0 },
    })
    expect(result.ok).toBe(false)
  })
})
