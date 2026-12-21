import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { macEditCommandOf, pressKey } from '../browser-action-keys.js'
import { cdpOf } from '../browser-cdp.js'
import { fakeContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const press = async (name) => {
  const fake = fakeContents()
  const result = await run(fake, { action: 'press', key: name })
  return { result, inputs: fake.state.inputs }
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
  return { result, calls, inputs: fake.state.inputs }
}

describe('press chords on the page', () => {
  test('Meta+a sets the meta modifier and types no character', async () => {
    const { result, inputs } = await pressOn({ platform: 'linux', key: 'Meta+a' })
    expect(result).toBe('Pressed Meta+a')
    expect(inputs).toEqual([
      { type: 'keyDown', keyCode: 'a', modifiers: ['meta'] },
      { type: 'keyUp', keyCode: 'a', modifiers: ['meta'] },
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
    const { result, inputs } = await press('Shift+Tab')
    expect(result.ok).toBe(true)
    expect(inputs[0]).toEqual({ type: 'keyDown', keyCode: 'Tab', modifiers: ['shift'] })
    expect(inputs.some((event) => event.type === 'char')).toBe(false)
  })

  test('Control+Enter presses Enter without its character', async () => {
    const { inputs } = await press('Control+Enter')
    expect(inputs[0]).toEqual({ type: 'keyDown', keyCode: 'Enter', modifiers: ['control'] })
    expect(inputs.some((event) => event.type === 'char')).toBe(false)
  })

  test('a single printable character types itself', async () => {
    const { result, inputs } = await press('x')
    expect(result.message.split('\n')[0]).toBe('Pressed x.')
    expect(inputs).toEqual([
      { type: 'keyDown', keyCode: 'x' },
      { type: 'char', keyCode: 'x' },
      { type: 'keyUp', keyCode: 'x' },
    ])
  })

  test('an uppercase character brings its own shift', async () => {
    const { inputs } = await press('A')
    expect(inputs).toEqual([
      { type: 'keyDown', keyCode: 'A', modifiers: ['shift'] },
      { type: 'char', keyCode: 'A', modifiers: ['shift'] },
      { type: 'keyUp', keyCode: 'A', modifiers: ['shift'] },
    ])
  })

  test('a function key goes through without text', async () => {
    const { inputs } = await press('F5')
    expect(inputs).toEqual([
      { type: 'keyDown', keyCode: 'F5' },
      { type: 'keyUp', keyCode: 'F5' },
    ])
  })

  test('Alt+ArrowDown keeps the arrow key name', async () => {
    const { inputs } = await press('Alt+ArrowDown')
    expect(inputs[0]).toEqual({ type: 'keyDown', keyCode: 'Down', modifiers: ['alt'] })
  })

  test('rejects a key it cannot parse', async () => {
    const fake = fakeContents()
    const result = await run(fake, { action: 'press', key: 'Hyper+x' })
    expect(result).toEqual({ ok: false, message: 'That key is not supported' })
    expect(fake.state.inputs).toEqual([])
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
