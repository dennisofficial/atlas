import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const press = async (name) => {
  const fake = fakeContents()
  const result = await run(fake, { action: 'press', key: name })
  return { result, inputs: fake.state.inputs }
}

describe('press chords on the page', () => {
  test('Meta+a sets the meta modifier and types no character', async () => {
    const { result, inputs } = await press('Meta+a')
    expect(result.message.split('\n')[0]).toBe('Pressed Meta+a.')
    expect(inputs).toEqual([
      { type: 'keyDown', keyCode: 'a', modifiers: ['meta'] },
      { type: 'keyUp', keyCode: 'a', modifiers: ['meta'] },
    ])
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
    const result = await run(fake, { action: 'press', key: 'Meta+a' })
    expect(result.ok).toBe(true)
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

  test('sends text with a plain character inside a frame', async () => {
    const fake = framed()
    await run(fake, { action: 'press', key: 'q' })
    const calls = fake.state.cdpCalls.filter((call) => call.method === 'Input.dispatchKeyEvent')
    expect(calls[0].params).toMatchObject({ type: 'keyDown', key: 'q', code: 'KeyQ', text: 'q' })
  })
})
