import { describe, expect, test } from 'bun:test'

import {
  refFor,
  refTargetOf,
  resetRefs,
  resolveObjectOf,
  staleRefMessage,
} from '../browser-cdp-refs.js'
import { fakePage } from './browser-action-fixture.js'

describe('the ref table', () => {
  test('gives the same node the same ref in one document', () => {
    const { page } = fakePage()
    const first = refFor({
      page,
      frameId: 'F1',
      loaderId: 'L1',
      backendNodeId: 5,
      describe: 'button "Go"',
    })
    const second = refFor({
      page,
      frameId: 'F1',
      loaderId: 'L1',
      backendNodeId: 5,
      describe: 'button "Go now"',
    })
    expect(first).toBe('e1')
    expect(second).toBe('e1')
  })

  test('refuses to reuse a ref across a replaced document and never recycles a number', () => {
    const { page } = fakePage()
    refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    const next = refFor({ page, frameId: 'F1', loaderId: 'L2', backendNodeId: 5 })
    expect(next).toBe('e2')
    resetRefs(page)
    expect(refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })).toBe('e1')
  })

  test('starts where the page says and reports every number it takes', () => {
    const { page } = fakePage()
    const issued = []
    page.firstRef = 40
    page.onRefIssued = (next) => issued.push(next)
    const first = refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    const again = refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    const second = refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 6 })
    expect([first, again, second]).toEqual(['e40', 'e40', 'e41'])
    expect(issued).toEqual([41, 42])
  })

  test('fails a ref whose document was replaced', async () => {
    const { page, state } = fakePage()
    const ref = refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    state.frameTree = { frame: { id: 'F1', loaderId: 'L2', url: 'https://example.com/' } }
    expect(refTargetOf({ page, ref })).rejects.toThrow(staleRefMessage(ref))
  })

  test('fails a ref whose frame left the page', async () => {
    const { page, state } = fakePage()
    const ref = refFor({ page, frameId: 'F9', loaderId: 'L1', backendNodeId: 5 })
    state.frameTree = { frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/' } }
    expect(refTargetOf({ page, ref })).rejects.toThrow(staleRefMessage(ref))
  })

  test('fails a ref that was never issued', async () => {
    const { page } = fakePage()
    expect(refTargetOf({ page, ref: 'e99' })).rejects.toThrow(staleRefMessage('e99'))
  })

  test('turns a node the page dropped into the stale message', async () => {
    const { page, state } = fakePage()
    const ref = refFor({ page, frameId: 'F1', loaderId: 'L1', backendNodeId: 5 })
    const target = await refTargetOf({ page, ref })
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
