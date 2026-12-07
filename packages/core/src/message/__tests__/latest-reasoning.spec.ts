import { describe, expect, it } from 'bun:test'

import { latestAssistantLayoutOf, withoutLatestReasoning } from '../latest-reasoning'
import type { Message } from '../message'

const thought = {
  type: 'reasoning' as const,
  text: 'hm',
  providerOptions: { anthropic: { signature: 's' } },
}
const call = { type: 'tool-call' as const, toolCallId: 'c1', toolName: 'read', input: {} }
const task: Message = { role: 'user', content: [{ type: 'text', text: 'audit it' }] }
const result: Message = {
  role: 'tool',
  content: [
    {
      type: 'tool-result',
      toolCallId: 'c1',
      toolName: 'read',
      output: { type: 'text', value: 'ok' },
    },
  ],
}

describe('withoutLatestReasoning', () => {
  it('drops the reasoning of the latest assistant message only', () => {
    const earlier: Message = {
      role: 'assistant',
      content: [thought, { type: 'text', text: 'first' }],
    }
    const latest: Message = { role: 'assistant', content: [thought, call, thought] }

    expect(withoutLatestReasoning([task, earlier, task, latest, result])).toEqual([
      task,
      earlier,
      task,
      { role: 'assistant', content: [call] },
      result,
    ])
  })

  it('removes a latest assistant message that held nothing but reasoning', () => {
    expect(withoutLatestReasoning([task, { role: 'assistant', content: [thought] }, task])).toEqual(
      [task, task],
    )
  })

  it('has nothing to drop when the latest assistant message carries no reasoning', () => {
    expect(
      withoutLatestReasoning([task, { role: 'assistant', content: [call] }, result]),
    ).toBeUndefined()
    expect(withoutLatestReasoning([task])).toBeUndefined()
  })
})

describe('latestAssistantLayoutOf', () => {
  it('names the part types of the latest assistant message in order', () => {
    expect(
      latestAssistantLayoutOf([
        task,
        { role: 'assistant', content: [thought, call, thought] },
        result,
      ]),
    ).toEqual(['reasoning', 'tool-call', 'reasoning'])
    expect(latestAssistantLayoutOf([task])).toEqual([])
  })
})
