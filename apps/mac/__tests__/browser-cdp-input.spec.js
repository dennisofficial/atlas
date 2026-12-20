import { describe, expect, test } from 'bun:test'

import {
  dispatchKeyOf,
  dispatchMouseOf,
  focusedInputSessionOf,
  inputSessionOf,
} from '../browser-cdp-input.js'
import { cdpOf } from '../browser-cdp.js'
import { fakeContents } from './browser-action-fixture.js'

const frameStateOf = () => {
  const frames = new Map([
    ['F1', { frameId: 'F1', sessionId: undefined, loaderId: 'L1', parentId: undefined }],
    ['F2', { frameId: 'F2', sessionId: undefined, loaderId: 'L2', parentId: 'F1' }],
    ['F3', { frameId: 'F3', sessionId: 'S3', loaderId: 'L3', parentId: 'F1' }],
    ['F4', { frameId: 'F4', sessionId: 'S3', loaderId: 'L4', parentId: 'F3' }],
  ])
  return { mainFrameId: 'F1', frames }
}

describe('input targets', () => {
  test('keeps same-process frames on the WebContents input path', () => {
    expect(inputSessionOf({ frameState: frameStateOf(), frameId: 'F1' })).toBeUndefined()
    expect(inputSessionOf({ frameState: frameStateOf(), frameId: 'F2' })).toBeUndefined()
  })

  test('routes a frame in another renderer to its own CDP session', () => {
    expect(inputSessionOf({ frameState: frameStateOf(), frameId: 'F3' })).toBe('S3')
    expect(inputSessionOf({ frameState: frameStateOf(), frameId: 'F4' })).toBe('S3')
  })
})

describe('CDP input dispatch', () => {
  test('maps a click to mouse pressed and released events at local coordinates', async () => {
    const { contents, state } = fakeContents()
    state.cdp = () => ({})
    await dispatchMouseOf({
      webContents: contents,
      sessionId: 'S3',
      type: 'mouseDown',
      x: 100,
      y: 18,
      button: 'left',
      clickCount: 1,
    })
    await dispatchMouseOf({
      webContents: contents,
      sessionId: 'S3',
      type: 'mouseUp',
      x: 100,
      y: 18,
      button: 'left',
      clickCount: 1,
    })
    const calls = state.cdpCalls.filter((call) => call.method === 'Input.dispatchMouseEvent')
    expect(calls.map((call) => call.params)).toEqual([
      { type: 'mousePressed', x: 100, y: 18, button: 'left', clickCount: 1 },
      { type: 'mouseReleased', x: 100, y: 18, button: 'left', clickCount: 1 },
    ])
    expect(calls.every((call) => call.sessionId === 'S3')).toBe(true)
  })

  test('sends a wheel event into a frame', async () => {
    const { contents, state } = fakeContents()
    state.cdp = () => ({})
    await dispatchMouseOf({
      webContents: contents,
      sessionId: 'S3',
      type: 'mouseWheel',
      x: 10,
      y: 20,
      deltaX: 0,
      deltaY: -240,
    })
    expect(state.cdpCalls.at(-1).params).toEqual({
      type: 'mouseWheel',
      x: 10,
      y: 20,
      deltaX: 0,
      deltaY: -240,
    })
  })

  test('carries the pressed button on a drag move', async () => {
    const { contents, state } = fakeContents()
    state.cdp = () => ({})
    await dispatchMouseOf({
      webContents: contents,
      sessionId: 'S3',
      type: 'mouseMove',
      x: 30,
      y: 40,
      button: 'left',
      buttons: 1,
    })
    expect(state.cdpCalls.at(-1).params).toEqual({
      type: 'mouseMoved',
      x: 30,
      y: 40,
      button: 'left',
      buttons: 1,
    })
  })

  test('presses Enter with its text and releases the key', async () => {
    const { contents, state } = fakeContents()
    state.cdp = () => ({})
    expect(await dispatchKeyOf({ webContents: contents, sessionId: 'S3', keyCode: 'Enter' })).toBe(
      true,
    )
    const calls = state.cdpCalls.filter((call) => call.method === 'Input.dispatchKeyEvent')
    expect(calls.map((call) => call.params.type)).toEqual(['keyDown', 'keyUp'])
    expect(calls[0].params).toMatchObject({ key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    expect(await dispatchKeyOf({ webContents: contents, sessionId: 'S3', keyCode: 'F13' })).toBe(
      false,
    )
  })
})

describe('the focused renderer', () => {
  test('stays on the WebContents path when no CDP session is attached', async () => {
    const { contents } = fakeContents()
    expect(await focusedInputSessionOf({ webContents: contents })).toBeUndefined()
  })

  test('returns the frame session whose document holds focus', async () => {
    const { contents, state } = fakeContents()
    state.childSessions = ['S1']
    state.cdp = (call) => {
      if (call.method === 'Page.getFrameTree')
        return { frameTree: { frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/' } } }
      if (call.method === 'Runtime.evaluate' && call.sessionId === 'S1')
        return { result: { value: true } }
      return { result: { value: false } }
    }
    await cdpOf(contents)
    expect(await focusedInputSessionOf({ webContents: contents })).toBe('S1')
  })

  test('stays on the WebContents path when the main document holds focus', async () => {
    const { contents, state } = fakeContents()
    state.childSessions = ['S1']
    state.cdp = (call) =>
      call.method === 'Page.getFrameTree'
        ? { frameTree: { frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/' } } }
        : { result: { value: false } }
    await cdpOf(contents)
    expect(await focusedInputSessionOf({ webContents: contents })).toBeUndefined()
  })
})
