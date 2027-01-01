import { describe, expect, it } from 'bun:test'

import { ECallState, type ToolCall } from '../../tool-runs'
import { classify } from '../classify'
import { EDetail, EToolClass } from '../kinds'
import { aCall, CWD } from './fixture'

const reading = (call: ToolCall) => classify({ call, cwd: CWD })

const backlog = (args: {
  input: Record<string, unknown>
  output?: Record<string, unknown>
  state?: ECallState
}): ToolCall =>
  aCall({
    name: 'backlog',
    input: args.input,
    output: args.output,
    modelText: 'the result text',
    ...(args.state === undefined ? {} : { state: args.state }),
  })

const cases: readonly { title: string; call: ToolCall; line: string }[] = [
  {
    title: 'says the backlog was listed',
    call: backlog({ input: { action: 'list' }, output: { action: 'list', total: 2 } }),
    line: 'Listed the backlog',
  },
  {
    title: 'quotes the query of a search',
    call: backlog({ input: { action: 'list', query: 'flaky' } }),
    line: 'Searched the backlog for “flaky”',
  },
  {
    title: 'names the item that was read',
    call: backlog({ input: { action: 'read', item: 12 } }),
    line: 'Read backlog item #12',
  },
  {
    title: 'takes the number of a new item from the result',
    call: backlog({ input: { action: 'add', title: 'x' }, output: { number: 14 } }),
    line: 'Added backlog item #14',
  },
  {
    title: 'names an update',
    call: backlog({ input: { action: 'update', item: 3 }, output: { number: 3, ok: true } }),
    line: 'Updated backlog item #3',
  },
  {
    title: 'names a claim',
    call: backlog({ input: { action: 'claim', item: 3 }, output: { number: 3, ok: true } }),
    line: 'Claimed backlog item #3',
  },
  {
    title: 'says a refused claim did not happen',
    call: backlog({ input: { action: 'claim', item: 3 }, output: { number: 3, ok: false } }),
    line: 'Could not claim backlog item #3',
  },
  {
    title: 'names a release',
    call: backlog({ input: { action: 'release', item: 3 }, output: { number: 3, ok: true } }),
    line: 'Released backlog item #3',
  },
  {
    title: 'addresses a question to the operator',
    call: backlog({ input: { action: 'ask', item: 3 }, output: { number: 3, ok: true } }),
    line: 'Asked you about backlog item #3',
  },
]

describe('backlog calls', () => {
  for (const { title, call, line } of cases) {
    it(title, () => {
      expect(reading(call)).toMatchObject({
        klass: EToolClass.External,
        line,
        failed: false,
        detail: EDetail.Output,
      })
    })
  }

  it('crosses out a call that failed as the call it was', () => {
    const call = backlog({ input: { action: 'read', item: 99 }, state: ECallState.Failed })

    expect(reading(call)).toMatchObject({ line: 'Read backlog item #99', failed: true })
  })

  it('leaves an action it does not know to the generic row', () => {
    const call = backlog({ input: { action: 'merge' } })

    expect(reading(call).line).toContain('backlog')
  })
})
