import { describe, expect, test } from 'bun:test'

import { scanIntoItems } from '../browser-cdp-scan.js'
import { fakeContents } from './browser-action-fixture.js'

const treeWith = ({ attributes = [] } = {}) => ({
  nodeId: 1,
  nodeType: 9,
  children: [
    {
      backendNodeId: 2,
      nodeName: 'MAIN',
      children: [
        {
          backendNodeId: 20,
          nodeName: 'DIV',
          children: [{ backendNodeId: 21, nodeName: 'DIV', attributes }],
        },
      ],
    },
  ],
})

const scanState = ({ candidates = [], tree = treeWith(), emitted = new Set() } = {}) => {
  const fake = fakeContents()
  const state = {
    webContents: fake.contents,
    candidates,
    emitted,
    tree,
    placements: new Map([['b:2', { childDepth: 1, startIndex: 0, endIndex: 1 }]]),
    items: [{ depth: 0, kind: 'landmark', line: 'main @e1', backendNodeId: 2 }],
  }
  state.cdp = (call) => {
    if (call.method === 'Page.createIsolatedWorld') return { executionContextId: 1 }
    if (call.method === 'Runtime.evaluate' && String(call.params.expression).includes('atlasScan'))
      return { result: { value: { candidates: state.candidates } } }
    if (call.method === 'Runtime.evaluate') return { result: { value: null } }
    if (call.method === 'DOM.getDocument') return { root: { nodeId: 1 } }
    if (call.method === 'DOM.describeNode') return { node: state.tree }
    return {}
  }
  return state
}

const scanWith = async (state) =>
  scanIntoItems({
    frameState: {
      webContents: state.webContents,
      mainFrameId: 'F1',
      frames: new Map([
        [
          'F1',
          { frameId: 'F1', sessionId: undefined, loaderId: 'L1', url: 'https://example.com/' },
        ],
      ]),
      cdp: { send: async (method, params) => state.cdp({ method, params }) },
    },
    frameId: 'F1',
    items: state.items,
    placements: state.placements,
    emitted: state.emitted,
  })

describe('the clickable scan', () => {
  test('adds a clickable without an accessible role under its nearest snapshot ancestor', async () => {
    const state = scanState({
      candidates: [{ token: '0', name: 'Reveal details' }],
      tree: treeWith({ attributes: ['data-atlas-scan', '0'] }),
    })
    await scanWith(state)
    expect(state.items).toEqual([
      { depth: 0, kind: 'landmark', line: 'main @e1', backendNodeId: 2 },
      {
        depth: 1,
        kind: 'control',
        line: 'clickable "Reveal details" @e1',
        backendNodeId: 21,
        role: 'clickable',
        name: 'Reveal details',
        ref: 'e1',
      },
    ])
  })

  test('places the clickable at the top level when no ancestor was snapshotted', async () => {
    const state = scanState({
      candidates: [{ token: '0', name: 'Floating' }],
      tree: treeWith({ attributes: ['data-atlas-scan', '0'] }),
    })
    state.placements = new Map()
    state.items = []
    await scanWith(state)
    expect(state.items).toEqual([
      {
        depth: 0,
        kind: 'control',
        line: 'clickable "Floating" @e1',
        backendNodeId: 21,
        role: 'clickable',
        name: 'Floating',
        ref: 'e1',
      },
    ])
  })

  test('skips a candidate the accessibility tree already emitted', async () => {
    const state = scanState({
      candidates: [{ token: '0', name: 'Button' }],
      tree: treeWith({ attributes: ['data-atlas-scan', '0'] }),
      emitted: new Set([21]),
    })
    await scanWith(state)
    expect(state.items.length).toBe(1)
  })

  test('keeps an unnamed clickable targetable', async () => {
    const state = scanState({
      candidates: [{ token: '0', name: '' }],
      tree: treeWith({ attributes: ['data-atlas-scan', '0'] }),
    })
    await scanWith(state)
    expect(state.items.at(-1).line).toBe('clickable @e1')
  })

  test('skips a candidate the DOM tree no longer holds', async () => {
    const state = scanState({ candidates: [{ token: '0', name: 'Gone' }] })
    await scanWith(state)
    expect(state.items.length).toBe(1)
  })
})
