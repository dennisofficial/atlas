import { describe, expect, test } from 'bun:test'

import { coordinateRootOf, frameOffsetOf, mainScrollOf, quadRectOf } from '../browser-cdp-frames.js'
import { fakeContents } from './browser-action-fixture.js'

const frameStateOf = () => {
  const frames = new Map([
    ['F1', { frameId: 'F1', sessionId: undefined, loaderId: 'L1', parentId: undefined }],
    ['F2', { frameId: 'F2', sessionId: undefined, loaderId: 'L2', parentId: 'F1' }],
    ['F3', { frameId: 'F3', sessionId: 'S3', loaderId: 'L3', parentId: 'F1' }],
    ['F4', { frameId: 'F4', sessionId: 'S3', loaderId: 'L4', parentId: 'F3' }],
  ])
  return { mainFrameId: 'F1', frames, cdp: { send: async () => ({}) } }
}

describe('coordinate roots', () => {
  test('keeps same-process frames on the main viewport', () => {
    expect(coordinateRootOf({ frameState: frameStateOf(), frameId: 'F1' }).frameId).toBe('F1')
    expect(coordinateRootOf({ frameState: frameStateOf(), frameId: 'F2' }).frameId).toBe('F1')
  })

  test('claims a viewport for an out-of-process frame and its subframes', () => {
    expect(coordinateRootOf({ frameState: frameStateOf(), frameId: 'F3' }).frameId).toBe('F3')
    expect(coordinateRootOf({ frameState: frameStateOf(), frameId: 'F4' }).frameId).toBe('F3')
  })
})

describe('frame offsets', () => {
  test('adds nothing for a same-process frame', async () => {
    const frameState = frameStateOf()
    frameState.cdp.send = async (method) =>
      method === 'DOM.getContentQuads' ? { quads: [[600, 100, 800, 100, 800, 136, 600, 136]] } : {}
    expect(await frameOffsetOf({ frameState, frameId: 'F2' })).toEqual({ x: 0, y: 0 })
  })

  test('adds the iframe rectangle for an out-of-process frame', async () => {
    const frameState = frameStateOf()
    const calls = []
    frameState.cdp.send = async (method, params) => {
      calls.push({ method, params })
      if (method === 'DOM.getFrameOwner') return { backendNodeId: 40 }
      if (method === 'DOM.getContentQuads')
        return { quads: [[600, 230, 840, 230, 840, 330, 600, 330]] }
      return {}
    }
    expect(await frameOffsetOf({ frameState, frameId: 'F3' })).toEqual({ x: 600, y: 230 })
    expect(calls[0].params).toEqual({ frameId: 'F3' })
  })

  test('reuses the out-of-process offset for a same-process child of it', async () => {
    const frameState = frameStateOf()
    frameState.cdp.send = async (method) => {
      if (method === 'DOM.getFrameOwner') return { backendNodeId: 40 }
      if (method === 'DOM.getContentQuads')
        return { quads: [[600, 230, 840, 230, 840, 330, 600, 330]] }
      return {}
    }
    expect(await frameOffsetOf({ frameState, frameId: 'F4' })).toEqual({ x: 600, y: 230 })
  })

  test('reads the main document scroll for a hit test', async () => {
    const { contents, state } = fakeContents()
    const frameState = frameStateOf()
    frameState.cdp.send = async () => ({ result: { value: { x: 0, y: 2670 } } })
    expect(await mainScrollOf({ frameState })).toEqual({ x: 0, y: 2670 })
    expect(state.cdpCalls).toEqual([])
    expect(contents.debugger).toBeDefined()
  })

  test('takes the first quad as a rectangle', () => {
    expect(quadRectOf([[8, 191, 312, 191, 312, 315, 8, 315]])).toEqual({
      x: 8,
      y: 191,
      width: 304,
      height: 124,
    })
    expect(quadRectOf([])).toBeUndefined()
  })
})
