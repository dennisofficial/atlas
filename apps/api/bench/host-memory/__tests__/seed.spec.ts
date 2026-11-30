import { describe, expect, it } from 'bun:test'

import { EVENTS_PER_TURN, hugeTurnsOf, toolResultBytesOf, turnBodies } from '../seed'

describe('synthetic history', () => {
  it('writes a complete turn with a matching tool call and result', () => {
    const bodies = turnBodies({ turn: 3, seed: 1, huge: false })
    expect(bodies).toHaveLength(EVENTS_PER_TURN)
    expect(bodies.map((body) => body.type)).toEqual([
      'turn-started',
      'user-said',
      'assistant-said',
      'tool-called',
      'tool-result',
      'assistant-said',
      'turn-ended',
    ])
  })

  it('makes a huge turn carry a 2.5 MB tool result', () => {
    const result = turnBodies({ turn: 0, seed: 1, huge: true }).find(
      (body) => body.type === 'tool-result',
    )
    const stdout = (result as { output: { stdout: string } }).output.stdout
    expect(stdout.length).toBe(2_500_000)
  })

  it('places huge turns only in long threads', () => {
    expect(hugeTurnsOf(1_000).size).toBe(0)
    expect(hugeTurnsOf(2_000).size).toBe(1)
    expect(hugeTurnsOf(20_000).size).toBe(3)
  })

  it('draws tool result sizes from the prod-like mix', () => {
    expect(toolResultBytesOf(0.1)).toBe(400)
    expect(toolResultBytesOf(0.9)).toBe(4_000)
    expect(toolResultBytesOf(0.99)).toBe(40_000)
    expect(toolResultBytesOf(0.999)).toBe(250_000)
  })
})
