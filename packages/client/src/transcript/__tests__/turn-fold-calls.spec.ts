import { describe, expect, it } from 'bun:test'

import { ETurnPart, type FoldCall, type TurnPart } from '../turn-fold'
import { keptCallsOf } from '../turn-fold-calls'

const work = (calls: FoldCall[]): TurnPart => ({
  kind: ETurnPart.Work,
  stopped: false,
  unsettled: false,
  edits: [],
  calls,
})

const message = (text: string): TurnPart => ({
  kind: ETurnPart.Message,
  text,
  streaming: false,
  stopped: false,
})

describe('keptCallsOf', () => {
  it('keeps a failed call that nothing recovered', () => {
    const body = [work([{ name: 'bash', failed: true }])]

    expect(keptCallsOf(body)).toEqual([{ part: 0, call: 0 }])
  })

  it('drops a failed call that a later call of the same part recovered', () => {
    const body = [
      work([
        { name: 'bash', failed: true },
        { name: 'bash', failed: false },
      ]),
    ]

    expect(keptCallsOf(body)).toEqual([])
  })

  it('drops a failed call that a later part recovered', () => {
    const body = [
      work([{ name: 'bash', failed: true }]),
      message('retrying'),
      work([{ name: 'bash', failed: false }]),
    ]

    expect(keptCallsOf(body)).toEqual([])
  })

  it('keeps a failed call whose later success is a different tool', () => {
    const body = [work([{ name: 'bash', failed: true }]), work([{ name: 'read', failed: false }])]

    expect(keptCallsOf(body)).toEqual([{ part: 0, call: 0 }])
  })

  it('keeps both failed attempts at the same tool', () => {
    const body = [
      work([
        { name: 'bash', failed: true },
        { name: 'bash', failed: true },
      ]),
    ]

    expect(keptCallsOf(body)).toEqual([
      { part: 0, call: 0 },
      { part: 0, call: 1 },
    ])
  })

  it('keeps calls in the order the parts flatten them', () => {
    const body = [
      work([
        { name: 'bash', failed: true },
        { name: 'read', failed: true },
      ]),
      message('thinking'),
      work([{ name: 'grep', failed: true }]),
    ]

    expect(keptCallsOf(body)).toEqual([
      { part: 0, call: 0 },
      { part: 0, call: 1 },
      { part: 2, call: 0 },
    ])
  })

  it('ignores message and images parts', () => {
    const body: TurnPart[] = [
      { kind: ETurnPart.Images },
      message('done'),
      work([{ name: 'bash', failed: true }]),
    ]

    expect(keptCallsOf(body)).toEqual([{ part: 2, call: 0 }])
  })

  it('is empty for a body with no failed calls', () => {
    const body = [work([{ name: 'bash', failed: false }]), message('done')]

    expect(keptCallsOf(body)).toEqual([])
  })
})
