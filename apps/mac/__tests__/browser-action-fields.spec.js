import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents } from './browser-action-fixture.js'

describe('fill, type and select', () => {
  test('focuses the field, replaces its text and reads the value back', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref: 'e3', text: 'hello@example.com' },
    })
    expect(result.message).toBe('Filled e3: value="hello".\nNothing on the page changed.')
    expect(state.focused).toBe(1)
    expect(state.worldCalls).toContainEqual({
      name: 'focusField',
      args: [{ ref: 'e3', select: true }],
    })
    expect(state.typed).toEqual(['hello@example.com'])
  })

  test('clears a field with empty text through delete', async () => {
    const { contents, state } = fakeContents()
    state.focus = { ok: true, password: false }
    state.field = { value: '', length: 0, password: false }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref: 'e3', text: '' },
    })
    expect(result.message).toBe('Filled e3: value="".\nNothing on the page changed.')
    expect(state.deleted).toBe(1)
    expect(state.typed).toEqual([])
  })

  test('never reads a password value back', async () => {
    const { contents, state } = fakeContents()
    state.field = { value: '', length: 9, password: true }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref: 'e4', text: 'hunter2!!' },
    })
    expect(result.message).toBe('Filled e4 (password, 9 characters).\nNothing on the page changed.')
    expect(result.message).not.toContain('hunter2')
  })

  test('reports a field that cannot take focus', async () => {
    const { contents, state } = fakeContents()
    state.focus = { error: 'Ref e3 cannot take focus' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref: 'e3', text: 'x' },
    })
    expect(result).toEqual({ ok: false, message: 'Ref e3 cannot take focus' })
    expect(state.typed).toEqual([])
  })

  test('types into the focused field and ignores a ref', async () => {
    const plain = fakeContents()
    const typed = await runBrowserAction({
      webContents: plain.contents,
      input: { action: 'type', text: 'hello world' },
    })
    expect(typed.message).toBe('Typed 11 characters.\nNothing on the page changed.')
    expect(plain.state.focused).toBe(1)
    expect(plain.state.typed).toEqual(['hello world'])

    const withRef = fakeContents()
    await runBrowserAction({
      webContents: withRef.contents,
      input: { action: 'type', ref: 'e7', text: 'hi' },
    })
    expect(withRef.state.worldCalls.some((call) => call.name === 'focusField')).toBe(false)
    expect(withRef.state.typed).toEqual(['hi'])
  })

  test('rejects empty text', async () => {
    const { contents } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'type', text: '' },
    })
    expect(result.ok).toBe(false)
  })

  test('selects an option by value or label', async () => {
    const { contents, state } = fakeContents()
    state.option = { ok: true, label: 'Canada' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'select', ref: 'e9', text: 'ca' },
    })
    expect(result.message).toBe('Selected "Canada" in e9.\nNothing on the page changed.')
    expect(state.worldCalls).toContainEqual({
      name: 'chooseOption',
      args: [{ ref: 'e9', text: 'ca' }],
    })
  })

  test('reports a select without that option', async () => {
    const { contents, state } = fakeContents()
    state.option = { error: 'Ref e9 has no option matching that text' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'select', ref: 'e9', text: 'Mars' },
    })
    expect(result).toEqual({ ok: false, message: 'Ref e9 has no option matching that text' })
  })
})

describe('press and scroll', () => {
  test('presses a named key into the focused element', async () => {
    const { contents, state } = fakeContents()
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'press', key: 'Enter' },
    })
    expect(result.message).toBe('Pressed Enter.\nNothing on the page changed.')
    expect(state.inputs).toEqual([
      { type: 'keyDown', keyCode: 'Enter' },
      { type: 'char', keyCode: '\r' },
      { type: 'keyUp', keyCode: 'Enter' },
    ])
  })

  test('ignores a ref on press rather than focusing it', async () => {
    const { contents, state } = fakeContents()
    await runBrowserAction({
      webContents: contents,
      input: { action: 'press', ref: 'e5', key: 'Enter' },
    })
    expect(state.worldCalls.some((call) => call.name === 'focusField')).toBe(false)
    expect(state.inputs[0]).toEqual({ type: 'keyDown', keyCode: 'Enter' })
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

  test('scrolls a ref into view', async () => {
    const { contents, state } = fakeContents()
    state.scrollTo = { x: 0, y: 1240 }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'scroll', ref: 'e11' },
    })
    expect(result).toEqual({ ok: true, message: 'Scrolled to 1240.', host: 'example.com' })
    expect(state.inputs).toEqual([])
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
