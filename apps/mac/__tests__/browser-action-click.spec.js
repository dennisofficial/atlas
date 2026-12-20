import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { clickHeadOf, clickSettingsOf } from '../browser-action-click.js'
import { inputTypesOf, signInContents } from './browser-action-fixture.js'

const refOf = (message, pattern) => new RegExp(pattern).exec(message)?.[1]

const withRef = async (pattern) => {
  const fake = signInContents()
  const snapshot = await runBrowserAction({
    webContents: fake.contents,
    input: { action: 'snapshot' },
  })
  return { ...fake, ref: refOf(snapshot.message, pattern) }
}

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

describe('click buttons and counts', () => {
  test('right-clicks with the right button', async () => {
    const fake = signInContents()
    const result = await run(fake, { action: 'click', x: 10, y: 20, button: 'right' })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toBe('Right-clicked 10, 20.')
    expect(
      fake.state.inputs
        .filter((event) => event.type !== 'mouseMove')
        .map((event) => [event.type, event.button, event.clickCount]),
    ).toEqual([
      ['mouseDown', 'right', 1],
      ['mouseUp', 'right', 1],
    ])
  })

  test('double-clicks with an increasing click count', async () => {
    const fake = signInContents()
    const result = await run(fake, { action: 'click', x: 10, y: 20, count: 2 })
    expect(result.message.split('\n')[0]).toBe('Double-clicked 10, 20.')
    expect(
      fake.state.inputs.filter((e) => e.type !== 'mouseMove').map((e) => e.clickCount),
    ).toEqual([1, 1, 2, 2])
  })

  test('triple-clicks', async () => {
    const fake = signInContents()
    const result = await run(fake, { action: 'click', x: 10, y: 20, count: 3 })
    expect(result.message.split('\n')[0]).toBe('Triple-clicked 10, 20.')
    expect(
      fake.state.inputs.filter((e) => e.type !== 'mouseMove').map((e) => e.clickCount),
    ).toEqual([1, 1, 2, 2, 3, 3])
  })

  test('middle-clicks', async () => {
    const fake = signInContents()
    const result = await run(fake, { action: 'click', x: 10, y: 20, button: 'middle' })
    expect(result.message.split('\n')[0]).toBe('Middle-clicked 10, 20.')
    expect(fake.state.inputs.at(-1)).toMatchObject({ type: 'mouseUp', button: 'middle' })
  })

  test('right-clicks a ref and names it', async () => {
    const fake = await withRef('button "Sign in" @(e\\d+)')
    fake.state.point = { x: 40, y: 60 }
    const result = await run(fake, { action: 'click', ref: fake.ref, button: 'right' })
    expect(result.message.split('\n')[0]).toBe(`Right-clicked ${fake.ref} (button "Sign in").`)
    expect(inputTypesOf(fake.state)).toContain('mouseDown')
  })

  test('right double-click says how many times', async () => {
    const fake = signInContents()
    const result = await run(fake, {
      action: 'click',
      x: 1,
      y: 2,
      button: 'right',
      count: 2,
    })
    expect(result.message.split('\n')[0]).toBe('Right-clicked 1, 2 twice.')
  })
})

describe('click settings and head', () => {
  test('defaults to a single left click', () => {
    expect(clickSettingsOf({})).toEqual({ button: 'left', count: 1 })
    expect(clickSettingsOf({ button: 'sideways', count: 9 })).toEqual({ button: 'left', count: 1 })
  })

  test('builds the head line from the button and count', () => {
    expect(
      clickHeadOf({
        ref: 'e3',
        describe: 'button "Go"',
        point: { x: 1, y: 2 },
        button: 'left',
        count: 1,
      }),
    ).toBe('Clicked e3 (button "Go").')
    expect(clickHeadOf({ ref: undefined, point: { x: 4, y: 5 }, button: 'middle', count: 3 })).toBe(
      'Middle-clicked 4, 5 3 times.',
    )
  })
})
