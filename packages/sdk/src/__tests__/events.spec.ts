import { describe, expect, test } from 'bun:test'

import { EAgentEvent, createAgent, type AgentEvent } from '../index'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

const collectUntilTurnEnd = async (iterable: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> => {
  const collected: AgentEvent[] = []
  for await (const event of iterable) {
    collected.push(event)
    if (event.type === EAgentEvent.TurnEnd) break
  }
  return collected
}

describe('event stream', () => {
  test('two concurrent iterators both receive every event', async () => {
    const agent = createAgent({ model: new ScriptedModel([{ text: 'hello world', streamMs: 5 }]) })
    const first = collectUntilTurnEnd(agent.events())
    const second = collectUntilTurnEnd(agent.events())

    await agent.send('hi')
    const [firstEvents, secondEvents] = await Promise.all([first, second])

    const typesOf = (events: readonly AgentEvent[]): string[] => events.map((event) => event.type)
    expect(typesOf(firstEvents)).toEqual(typesOf(secondEvents))
    expect(firstEvents.some((event) => event.type === EAgentEvent.TextDelta)).toBe(true)
    expect(secondEvents.some((event) => event.type === EAgentEvent.TextDelta)).toBe(true)
    expect(firstEvents.at(-1)?.type).toBe(EAgentEvent.TurnEnd)
    expect(secondEvents.at(-1)?.type).toBe(EAgentEvent.TurnEnd)
  })
})
