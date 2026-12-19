import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { collectAgentEvents, defineEval, runEval, scriptedModel } from '../testing'

describe('collectAgentEvents', () => {
  test('collects the events a turn emits', async () => {
    const result = await runEval(
      defineEval({
        name: 'collector',
        model: scriptedModel(['hi']),
        createAgent: { analytics: false },
        run: async (t) => {
          const collector = collectAgentEvents(t.agent)
          await t.send('hello')
          await new Promise((resolve) => setTimeout(resolve, 10))
          collector.stop()
          t.check(
            'saw a turn end',
            collector.events.some((event) => event.type === 'turn-end'),
          )
          t.check(
            'saw a step',
            collector.events.some((event) => event.type === 'step-end'),
          )
        },
      }),
    )

    expect(result.passed).toBe(true)
    expect(result.assertions).toHaveLength(2)
  })

  test('stop ends the iteration and runs the reader cleanup', async () => {
    let detached = 0
    const idle = {
      events: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<IteratorResult<never>>(() => undefined),
          return: async () => {
            detached += 1
            return { done: true, value: undefined }
          },
        }),
      }),
    } as unknown as Parameters<typeof collectAgentEvents>[0]

    const collector = collectAgentEvents(idle)
    collector.stop()

    expect(detached).toBe(1)
  })

  test('stop drops an event that arrives while the reader is parked', async () => {
    let resume: ((result: IteratorResult<AgentEvent>) => void) | undefined
    const idle = {
      events: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<IteratorResult<AgentEvent>>((resolve) => (resume = resolve)),
          return: async () => ({ done: true, value: undefined }),
        }),
      }),
    } as unknown as Parameters<typeof collectAgentEvents>[0]

    const collector = collectAgentEvents(idle)
    collector.stop()
    resume?.({ done: false, value: { type: 'turn-end', outcome: {} } as AgentEvent })
    await new Promise((resolve) => setTimeout(resolve, 5))

    expect(collector.events).toHaveLength(0)
  })

  test('stop freezes the list the collector already read', async () => {
    const result = await runEval(
      defineEval({
        name: 'collector stop',
        model: scriptedModel(['hi']),
        createAgent: { analytics: false },
        run: async (t) => {
          const collector = collectAgentEvents(t.agent)
          await t.send('hello')
          await new Promise((resolve) => setTimeout(resolve, 10))
          collector.stop()
          const seen = collector.events.length
          await t.send('again')
          await new Promise((resolve) => setTimeout(resolve, 20))
          t.check('the list stopped growing', collector.events.length === seen, String(seen))
        },
      }),
    )

    expect(result.passed).toBe(true)
  })
})
