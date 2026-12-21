import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { dragPath, dragTo } from '../browser-action-drag.js'
import { emitCdp, signInContents } from './browser-action-fixture.js'
import { cdpDefaultOf } from './browser-action-fixture-cdp.js'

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

  test('completes an intercepted drag at the drop point, then releases the mouse', async () => {
    const fake = signInContents()
    const data = { items: [{ mimeType: 'text/plain', data: 'card' }], dragOperationsMask: -1 }
    intercepting({ fake, data })
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', x: 10, y: 10, toX: 200, toY: 110 },
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(cdpOfMethod(fake.state, 'Input.dispatchDragEvent').map((call) => call.params)).toEqual([
      { type: 'dragEnter', x: 200, y: 110, data },
      { type: 'dragOver', x: 200, y: 110, data },
      { type: 'drop', x: 200, y: 110, data },
    ])
    expect(fake.state.inputs.at(-1)).toMatchObject({ type: 'mouseUp', x: 200, y: 110 })
    const toggles = cdpOfMethod(fake.state, 'Input.setInterceptDrags')
    expect(toggles.map((call) => call.params.enabled)).toEqual([true, false])
  })

  test('dispatches the drop in the frame-local viewport of the frame session', async () => {
    const fake = signInContents()
    const data = { items: [{ mimeType: 'text/plain', data: 'card' }], dragOperationsMask: -1 }
    intercepting({ fake, data })
    const from = { x: 120, y: 240, input: { sessionId: 'S3', x: 20, y: 40 } }
    const to = { x: 420, y: 300, input: { sessionId: 'S3', x: 200, y: 110 } }
    await dragTo({ webContents: fake.contents, from, to, animate: false })
    const drops = cdpOfMethod(fake.state, 'Input.dispatchDragEvent')
    expect(
      drops.map((call) => [call.params.type, call.params.x, call.params.y, call.sessionId]),
    ).toEqual([
      ['dragEnter', 200, 110, 'S3'],
      ['dragOver', 200, 110, 'S3'],
      ['drop', 200, 110, 'S3'],
    ])
  })

  test('waits for the drop of a draggable source that starts late', async () => {
    const fake = signInContents()
    const data = { items: [{ mimeType: 'text/plain', data: 'card' }], dragOperationsMask: -1 }
    fake.state.cdp = (call) => {
      if (call.method === 'Input.setInterceptDrags' && call.params.enabled === true)
        setTimeout(
          () => emitCdp({ state: fake.state, method: 'Input.dragIntercepted', params: { data } }),
          80,
        )
      return {}
    }
    const from = { x: 80, y: 300 }
    const to = { x: 440, y: 300 }
    await dragTo({ webContents: fake.contents, from, to, animate: false, draggable: true })
    expect(
      cdpOfMethod(fake.state, 'Input.dispatchDragEvent').map((call) => call.params.type),
    ).toEqual(['dragEnter', 'dragOver', 'drop'])
  })

  test('completes the drop of a draggable ref', async () => {
    const fake = signInContents()
    const data = { items: [{ mimeType: 'text/plain', data: 'card' }], dragOperationsMask: -1 }
    const base = cdpDefaultOf(fake.state)
    fake.state.cdp = (call) => {
      const declaration = call.params.functionDeclaration ?? ''
      if (call.method === 'Runtime.callFunctionOn' && declaration.includes('atlasDraggable')) {
        const check = new Function(`return (${declaration})`)()
        const element = { draggable: true, closest: () => element }
        return { result: { value: check.call(element) } }
      }
      if (call.method === 'Input.setInterceptDrags' && call.params.enabled === true)
        queueMicrotask(() =>
          emitCdp({ state: fake.state, method: 'Input.dragIntercepted', params: { data } }),
        )
      return base(call)
    }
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
    expect(result.ok).toBe(true)
    expect(
      cdpOfMethod(fake.state, 'Input.dispatchDragEvent').map((call) => call.params.type),
    ).toEqual(['dragEnter', 'dragOver', 'drop'])
  })

  test('cancels an intercepted drag whose drop the page rejects', async () => {
    const fake = signInContents()
    const data = { items: [{ mimeType: 'text/plain', data: 'card' }], dragOperationsMask: -1 }
    intercepting({ fake, data })
    const answer = fake.state.cdp
    fake.state.cdp = (call) => {
      answer(call)
      if (call.method === 'Input.dispatchDragEvent' && call.params.type === 'drop')
        return new Error('Not attached to a drag')
      return {}
    }
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'drag', x: 10, y: 10, toX: 200, toY: 110 },
      animate: false,
    })
    const types = cdpOfMethod(fake.state, 'Input.dispatchDragEvent').map((call) => call.params.type)
    expect(types).toEqual(['dragEnter', 'dragOver', 'drop', 'dragCancel'])
    expect(fake.state.inputs.at(-1)).toMatchObject({ type: 'mouseUp', x: 200, y: 110 })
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
