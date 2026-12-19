import { describe, expect, test } from 'bun:test'

import { createAgent, type AgentEvent } from '../index'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

const collectUntilTurnEnd = async (iterable: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> => {
  const collected: AgentEvent[] = []
  for await (const event of iterable) {
    collected.push(event)
    if (event.type === 'turn-end') break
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
    expect(firstEvents.some((event) => event.type === 'chunk')).toBe(true)
    expect(secondEvents.some((event) => event.type === 'chunk')).toBe(true)
    expect(firstEvents.at(-1)?.type).toBe('turn-end')
    expect(secondEvents.at(-1)?.type).toBe('turn-end')
  })

  test('returning the iterator detaches the reader at once', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'hello', streamMs: 5 }]),
      analytics: false,
    })
    const iterator = agent.events()[Symbol.asyncIterator]()
    const pending = iterator.next()

    await iterator.return?.(undefined)

    expect(await pending).toEqual({ done: true, value: undefined })
    expect(await iterator.next()).toEqual({ done: true, value: undefined })
  })

  test('two pending reads each get an event, and return settles the rest', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'hello', streamMs: 5 }]),
      analytics: false,
    })
    const iterator = agent.events()[Symbol.asyncIterator]()
    const first = iterator.next()
    const second = iterator.next()

    const sending = agent.send('hi')

    const one = await first
    const two = await second
    expect(one.done).toBe(false)
    expect(two.done).toBe(false)

    const third = iterator.next()
    await iterator.return?.(undefined)
    expect(await third).toEqual({ done: true, value: undefined })
    await sending
  })
})
