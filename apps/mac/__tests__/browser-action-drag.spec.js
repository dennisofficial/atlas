import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { dragPath } from '../browser-action-drag.js'
import { emitCdp, signInContents } from './browser-action-fixture.js'

const refOf = (message, pattern) => new RegExp(pattern).exec(message)?.[1]

const slugs = (state) =>
  state.inputs.map((event) => [event.type, Math.round(event.x), Math.round(event.y)])

const intercepting = ({ fake, data }) => {
  fake.state.cdp = (call) => {
    if (call.method === 'Input.setInterceptDrags' && call.params.enabled === true) {
      if (data === undefined) return {}
      queueMicrotask(() =>
        emitCdp({
          state: fake.state,
          method: 'Input.dragIntercepted',
          params: { data },
          sessionId: call.sessionId,
        }),
      )
    }
    return {}
  }
}

const cdpOfMethod = (state, method) => state.cdpCalls.filter((call) => call.method === method)

describe('drag', () => {
  test('presses, moves in steps and releases at the end point', async () => {
    const fake = signInContents()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', x: 10, y: 10, toX: 200, toY: 110 },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toBe('Dragged 10, 10 to 200, 110.')
    const events = slugs(fake.state)
    expect(events[0]).toEqual(['mouseMove', 10, 10])
    expect(events[1]).toEqual(['mouseDown', 10, 10])
    const moves = events.slice(2, -1)
    expect(moves).toHaveLength(10)
    expect(moves.every(([type]) => type === 'mouseMove')).toBe(true)
    expect(moves.at(-1)).toEqual(['mouseMove', 200, 110])
    expect(events.at(-1)).toEqual(['mouseUp', 200, 110])
    const held = fake.state.inputs.filter((event) => event.type === 'mouseMove').slice(1)
    expect(held.every((event) => event.button === 'left')).toBe(true)
  })

  test('drags from a ref to a point and names the ref', async () => {
    const fake = signInContents()
    const snapshot = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot' },
    })
    const ref = refOf(snapshot.message, 'button "Sign in" @(e\\d+)')
    fake.state.point = { x: 120, y: 240 }
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', ref, toX: 300, toY: 320 },
      animate: false,
    })
    expect(result.message.split('\n')[0]).toBe(`Dragged ${ref} (button "Sign in") to 300, 320.`)
    expect(fake.state.inputs[1]).toMatchObject({ type: 'mouseDown', x: 120, y: 240 })
    expect(fake.state.inputs.at(-1)).toMatchObject({ type: 'mouseUp', x: 300, y: 320 })
  })

  test('measures the path between the two points', () => {
    const path = dragPath({ from: { x: 0, y: 0 }, to: { x: 100, y: 50 } })
    expect(path).toHaveLength(10)
    expect(path[0]).toEqual({ x: 10, y: 5 })
    expect(path.at(-1)).toEqual({ x: 100, y: 50 })
  })

  test('refuses a drag between two renderers', async () => {
    const fake = signInContents()
    const frame = { id: 'F3', loaderId: 'L3', url: 'https://frame.example/' }
    fake.state.childSessions = ['S3']
    fake.state.sessionTrees = { S3: { frame } }
    fake.state.frameTree = {
      frame: { id: 'F1', loaderId: 'L1', url: fake.state.url },
      childFrames: [{ frame }],
    }
    fake.state.frameOwners = {}
    fake.state.point = { x: 120, y: 240 }
    const { refFor } = await import('../browser-cdp-refs.js')
    const ref = refFor({
      webContents: fake.contents,
      frameId: 'F3',
      loaderId: 'L3',
      backendNodeId: 40,
      describe: 'button "In frame"',
    })
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', ref, toX: 20, toY: 20 },
      animate: false,
    })
    expect(result).toEqual({ ok: false, message: 'Drag between frames is not supported' })
  })

  test('cancels a drag the page started so the next action keeps its input', async () => {
    const fake = signInContents()
    const data = { items: [{ mimeType: 'text/plain', data: 'card' }], dragOperationsMask: -1 }
    intercepting({ fake, data })
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', x: 10, y: 10, toX: 200, toY: 110 },
      animate: false,
    })
    const cancels = cdpOfMethod(fake.state, 'Input.dispatchDragEvent')
    expect(cancels).toHaveLength(1)
    expect(cancels[0].params).toEqual({ type: 'dragCancel', x: 200, y: 110, data })
    const toggles = cdpOfMethod(fake.state, 'Input.setInterceptDrags')
    expect(toggles.map((call) => call.params.enabled)).toEqual([true, false])
  })

  test('leaves the drag alone when the page starts none', async () => {
    const fake = signInContents()
    intercepting({ fake })
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', x: 10, y: 10, toX: 200, toY: 110 },
      animate: false,
    })
    expect(cdpOfMethod(fake.state, 'Input.dispatchDragEvent')).toHaveLength(0)
    expect(cdpOfMethod(fake.state, 'Input.setInterceptDrags')).toHaveLength(2)
  })
})
