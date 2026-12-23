import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents, methodCallsOf, signInContents } from './browser-action-fixture.js'

const refOf = (message, pattern) => new RegExp(pattern).exec(message)?.[1]

const withRef = async (pattern) => {
  const fake = signInContents()
  const snapshot = await runBrowserAction({
    webContents: fake.contents,
    input: { action: 'snapshot' },
  })
  return { ...fake, ref: refOf(snapshot.message, pattern) }
}

const callNames = (state) =>
  methodCallsOf(state, 'Runtime.callFunctionOn').map(
    (call) => /function (atlas\w+)/.exec(call.params.functionDeclaration)?.[1],
  )

describe('fill, type and select', () => {
  test('fills the field without native focus and reads the value back', async () => {
    const { contents, state, ref } = await withRef('textbox "Email" @(e\\d+)')
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref, text: 'hello@example.com' },
    })
    expect(result.message).toBe(`Filled ${ref}: value="hello".\nNothing on the page changed.`)
    expect(state.focused).toBe(0)
    expect(callNames(state)).toContain('atlasFocus')
    expect(callNames(state)).toContain('atlasRead')
    expect(state.typed).toEqual(['hello@example.com'])
  })

  test('clears a field with empty text through delete', async () => {
    const { contents, state, ref } = await withRef('textbox "Email" @(e\\d+)')
    state.focus = { focused: true, password: false }
    state.field = { value: '', length: 0, password: false }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref, text: '' },
    })
    expect(result.message).toBe(`Filled ${ref}: value="".\nNothing on the page changed.`)
    expect(state.deleted).toBe(1)
    expect(state.typed).toEqual([])
  })

  test('never reads a password value back', async () => {
    const { contents, state, ref } = await withRef('textbox "Email" @(e\\d+)')
    state.field = { value: '', length: 9, password: true }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref, text: 'hunter2!!' },
    })
    expect(result.message).toBe(
      `Filled ${ref} (password, 9 characters).\nNothing on the page changed.`,
    )
    expect(result.message).not.toContain('hunter2')
  })

  test('reports a field that cannot take focus', async () => {
    const { contents, state, ref } = await withRef('textbox "Email" @(e\\d+)')
    state.focus = { focused: false, password: false }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'fill', ref, text: 'x' },
    })
    expect(result).toEqual({ ok: false, message: `Ref ${ref} cannot take focus` })
    expect(state.typed).toEqual([])
  })

  test('types into the focused field and ignores a ref', async () => {
    const plain = fakeContents()
    const typed = await runBrowserAction({
      webContents: plain.contents,
      input: { action: 'type', text: 'hello world' },
    })
    expect(typed.message).toBe('Typed 11 characters.\nNothing on the page changed.')
    expect(plain.state.focused).toBe(0)
    expect(plain.state.typed).toEqual(['hello world'])

    const withAriaRef = fakeContents()
    await runBrowserAction({
      webContents: withAriaRef.contents,
      input: { action: 'type', ref: 'e7', text: 'hi' },
    })
    expect(methodCallsOf(withAriaRef.state, 'Runtime.callFunctionOn')).toEqual([])
    expect(withAriaRef.state.typed).toEqual(['hi'])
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
    const { contents, state, ref } = await withRef('checkbox "Remember me" @(e\\d+)')
    state.option = { label: 'Canada' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'select', ref, text: 'ca' },
    })
    expect(result.message).toBe(`Selected "Canada" in ${ref}.\nNothing on the page changed.`)
    expect(callNames(state)).toContain('atlasChoose')
  })

  test('reports a select without that option', async () => {
    const { contents, state, ref } = await withRef('checkbox "Remember me" @(e\\d+)')
    state.option = { error: 'none', names: '"United States", "Canada"' }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'select', ref, text: 'Mars' },
    })
    expect(result).toEqual({
      ok: false,
      message: `Ref ${ref} has no option "Mars". Pick one by its label: "United States", "Canada".`,
    })
  })

  test('reports a ref that is not a native select', async () => {
    const { contents, state, ref } = await withRef('checkbox "Remember me" @(e\\d+)')
    state.option = { notSelect: true }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'select', ref, text: 'ca' },
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('is not a native select')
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
    expect(state.focused).toBe(0)
    expect(state.inputs).toEqual([])
    expect(state.keys).toEqual([
      { type: 'keyDown', key: 'Enter', modifiers: 0, text: '\r' },
      { type: 'keyUp', key: 'Enter', modifiers: 0 },
    ])
  })

  test('ignores a ref on press rather than focusing it', async () => {
    const { contents, state } = fakeContents()
    await runBrowserAction({
      webContents: contents,
      input: { action: 'press', ref: 'e5', key: 'Enter' },
    })
    expect(methodCallsOf(state, 'Runtime.callFunctionOn')).toEqual([])
    expect(state.keys[0]).toMatchObject({ type: 'keyDown', key: 'Enter' })
  })

  test('maps the short arrow names to DOM keys', async () => {
    const { contents, state } = fakeContents()
    await runBrowserAction({ webContents: contents, input: { action: 'press', key: 'Down' } })
    expect(state.keys[0]).toMatchObject({ type: 'keyDown', key: 'ArrowDown' })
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
    const { contents, state, ref } = await withRef('textbox "Email" @(e\\d+)')
    state.scrollTo = { x: 0, y: 1240 }
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'scroll', ref },
    })
    expect(result).toEqual({ ok: true, message: 'Scrolled to 1240.', host: 'example.org' })
    expect(state.inputs).toEqual([])
    expect(callNames(state)).toContain('atlasScroll')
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
