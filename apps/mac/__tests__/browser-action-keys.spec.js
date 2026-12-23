import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { macEditCommandOf, pressKey } from '../browser-action-keys.js'
import { cdpOf } from '../browser-cdp.js'
import { fakeContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const press = async (name) => {
  const fake = fakeContents()
  const result = await run(fake, { action: 'press', key: name })
  return { result, keys: fake.state.keys }
}

const pressOnFake = async ({ fake, platform, key }) => {
  await cdpOf(fake.contents)
  const result = await pressKey({ webContents: fake.contents, input: { key }, platform })
  return { result }
}

const pressOn = async ({ platform, key }) => {
  const fake = fakeContents()
  const { result } = await pressOnFake({ fake, platform, key })
  const calls = fake.state.cdpCalls.filter((call) => call.method === 'Input.dispatchKeyEvent')
  return { result, calls, inputs: fake.state.inputs, keys: fake.state.keys }
}

describe('press chords on the page', () => {
  test('Meta+a sets the meta modifier and types no character', async () => {
    const { result, keys } = await pressOn({ platform: 'linux', key: 'Meta+a' })
    expect(result).toBe('Pressed Meta+a')
    expect(keys).toEqual([
      { type: 'keyDown', key: 'a', modifiers: 4 },
      { type: 'keyUp', key: 'a', modifiers: 4 },
    ])
  })

  test('Meta+a runs the select all command on macOS and still fires the meta keydown', async () => {
    const { result, calls, inputs } = await pressOn({ platform: 'darwin', key: 'Meta+a' })
    expect(result).toBe('Pressed Meta+a')
    expect(inputs).toEqual([])
    expect(calls.map((call) => call.params)).toEqual([
      {
        key: 'a',
        code: 'KeyA',
        windowsVirtualKeyCode: 65,
        nativeVirtualKeyCode: 65,
        modifiers: 4,
        type: 'keyDown',
        commands: ['selectAll'],
      },
      {
        key: 'a',
        code: 'KeyA',
        windowsVirtualKeyCode: 65,
        nativeVirtualKeyCode: 65,
        modifiers: 4,
        type: 'keyUp',
      },
    ])
  })

  test('maps only the macOS editing chords to their commands', () => {
    const of = (key, modifiers) => macEditCommandOf({ key, modifiers, platform: 'darwin' })
    expect(of('a', ['Meta'])).toBe('selectAll')
    expect(of('c', ['Meta'])).toBe('copy')
    expect(of('x', ['Meta'])).toBe('cut')
    expect(of('v', ['Meta'])).toBe('paste')
    expect(of('z', ['Meta'])).toBe('undo')
    expect(of('z', ['Meta', 'Shift'])).toBe('redo')
    expect(of('a', ['Control'])).toBeUndefined()
    expect(of('a', ['Meta', 'Alt'])).toBeUndefined()
    expect(of('b', ['Meta'])).toBeUndefined()
    expect(macEditCommandOf({ key: 'a', modifiers: ['Meta'], platform: 'linux' })).toBeUndefined()
  })

  test('Shift+Tab carries shift and follows the tab order', async () => {
    const { result, keys } = await press('Shift+Tab')
    expect(result.ok).toBe(true)
    expect(keys[0]).toEqual({ type: 'keyDown', key: 'Tab', modifiers: 8 })
  })

  test('Control+Enter presses Enter without its character', async () => {
    const { keys } = await press('Control+Enter')
    expect(keys[0]).toEqual({ type: 'keyDown', key: 'Enter', modifiers: 2 })
  })

  test('a single printable character types itself', async () => {
    const { result, keys } = await press('x')
    expect(result.message.split('\n')[0]).toBe('Pressed x.')
    expect(keys).toEqual([
      { type: 'keyDown', key: 'x', modifiers: 0, text: 'x' },
      { type: 'keyUp', key: 'x', modifiers: 0 },
    ])
  })

  test('an uppercase character brings its own shift', async () => {
    const { keys } = await press('A')
    expect(keys).toEqual([
      { type: 'keyDown', key: 'A', modifiers: 8, text: 'A' },
      { type: 'keyUp', key: 'A', modifiers: 8 },
    ])
  })

  test('a function key goes through without text', async () => {
    const { keys } = await press('F5')
    expect(keys).toEqual([
      { type: 'keyDown', key: 'F5', modifiers: 0 },
      { type: 'keyUp', key: 'F5', modifiers: 0 },
    ])
  })

  test('Alt+ArrowDown keeps the arrow key name', async () => {
    const { keys } = await press('Alt+ArrowDown')
    expect(keys[0]).toEqual({ type: 'keyDown', key: 'ArrowDown', modifiers: 1 })
  })

  test('rejects a key it cannot parse', async () => {
    const fake = fakeContents()
    const result = await run(fake, { action: 'press', key: 'Hyper+x' })
    expect(result).toEqual({ ok: false, message: 'That key is not supported' })
    expect(fake.state.keys).toEqual([])
  })
})

describe('press chords inside a frame', () => {
  const framed = () => {
    const fake = fakeContents()
    fake.state.childSessions = ['S1']
    fake.state.cdp = (call) => {
      if (call.method === 'Page.getFrameTree')
        return {
          frameTree:
            call.sessionId === 'S1'
              ? { frame: { id: 'F3', loaderId: 'L3', url: 'https://frame.example/' } }
              : { frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/' } },
        }
      if (call.method === 'Runtime.evaluate' && call.sessionId === 'S1')
        return { result: { value: true } }
      if (call.method === 'Runtime.evaluate') return { result: { value: false } }
      return {}
    }
    return fake
  }

  test('dispatches the chord into the frame session with modifier bits', async () => {
    const fake = framed()
    const { result } = await pressOnFake({ fake, platform: 'linux', key: 'Meta+a' })
    expect(result).toBe('Pressed Meta+a')
    const calls = fake.state.cdpCalls.filter((call) => call.method === 'Input.dispatchKeyEvent')
    expect(calls.map((call) => call.params)).toEqual([
      {
        key: 'a',
        code: 'KeyA',
        windowsVirtualKeyCode: 65,
        nativeVirtualKeyCode: 65,
        modifiers: 4,
        type: 'keyDown',
      },
      {
        key: 'a',
        code: 'KeyA',
        windowsVirtualKeyCode: 65,
        nativeVirtualKeyCode: 65,
        modifiers: 4,
        type: 'keyUp',
      },
    ])
    expect(calls.every((call) => call.sessionId === 'S1')).toBe(true)
    expect(fake.state.inputs).toEqual([])
  })

  test('runs the editing command inside the focused frame on macOS', async () => {
    const fake = framed()
    await pressOnFake({ fake, platform: 'darwin', key: 'Meta+a' })
    const calls = fake.state.cdpCalls.filter((call) => call.method === 'Input.dispatchKeyEvent')
    expect(calls[0].params).toMatchObject({
      type: 'keyDown',
      commands: ['selectAll'],
      modifiers: 4,
    })
    expect(calls.every((call) => call.sessionId === 'S1')).toBe(true)
  })

  test('sends text with a plain character inside a frame', async () => {
    const fake = framed()
    await pressOnFake({ fake, platform: 'linux', key: 'q' })
    const calls = fake.state.cdpCalls.filter((call) => call.method === 'Input.dispatchKeyEvent')
    expect(calls[0].params).toMatchObject({ type: 'keyDown', key: 'q', code: 'KeyQ', text: 'q' })
  })
})
