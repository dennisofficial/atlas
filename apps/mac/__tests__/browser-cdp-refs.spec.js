import { describe, expect, test } from 'bun:test'

import {
  refFor,
  refTargetOf,
  resetRefs,
  resolveObjectOf,
  staleRefMessage,
} from '../browser-cdp-refs.js'
import { fakeContents } from './browser-action-fixture.js'

describe('the ref table', () => {
  test('gives the same node the same ref in one document', () => {
    const { contents } = fakeContents()
    const first = refFor({
      webContents: contents,
      frameId: 'F1',
      loaderId: 'L1',
      backendNodeId: 5,
      describe: 'button "Go"',
    })
    const second = refFor({
      webContents: contents,
      frameId: 'F1',
      loaderId: 'L1',
      backendNodeId: 5,
      describe: 'button "Go now"',
    })
    expect(first).toBe('e1')
    expect(second).toBe('e1')
  })

  test('refuses to reuse a ref across a replaced document and never recycles a number', () => {
    const { contents } = fakeContents()
    refFor({ webContents: contents, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    const next = refFor({ webContents: contents, frameId: 'F1', loaderId: 'L2', backendNodeId: 5 })
    expect(next).toBe('e2')
    resetRefs(contents)
    expect(refFor({ webContents: contents, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })).toBe(
      'e1',
    )
  })

  test('fails a ref whose document was replaced', async () => {
    const { contents, state } = fakeContents()
    const ref = refFor({ webContents: contents, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    state.frameTree = { frame: { id: 'F1', loaderId: 'L2', url: 'https://example.com/' } }
    expect(refTargetOf({ webContents: contents, ref })).rejects.toThrow(staleRefMessage(ref))
  })

  test('fails a ref whose frame left the page', async () => {
    const { contents, state } = fakeContents()
    const ref = refFor({ webContents: contents, frameId: 'F9', loaderId: 'L1', backendNodeId: 5 })
    state.frameTree = { frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/' } }
    expect(refTargetOf({ webContents: contents, ref })).rejects.toThrow(staleRefMessage(ref))
  })

  test('fails a ref that was never issued', async () => {
    const { contents } = fakeContents()
    expect(refTargetOf({ webContents: contents, ref: 'e99' })).rejects.toThrow(
      staleRefMessage('e99'),
    )
  })

  test('turns a node the page dropped into the stale message', async () => {
    const { contents, state } = fakeContents()
    const ref = refFor({ webContents: contents, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    const target = await refTargetOf({ webContents: contents, ref })
    state.cdp = (call) =>
      call.method === 'DOM.resolveNode' ? new Error('No node with given id') : {}
    expect(
      resolveObjectOf({
        frameState: target.frameState,
        record: target.record,
        sessionId: undefined,
      }),
    ).rejects.toThrow(staleRefMessage(ref))
  })
})
