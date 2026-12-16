import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent, type Agent } from '../index'

const firstDelta = (agent: Agent) =>
  new Promise<void>((resolve) => {
    agent.on('chunk', ({ chunk }) => {
      if (chunk.type === 'text-delta') resolve()
    })
  })

const textOf = (request: { assembled: unknown } | undefined): string =>
  JSON.stringify(request?.assembled)

describe('interrupt settlement', () => {
  test('a send during abort settlement does not replay on a later turn', async () => {
    const model = new ScriptedModel([{ text: 'x'.repeat(60), streamMs: 600 }, { text: 'next' }])
    const agent = createAgent({ model })

    const streaming = firstDelta(agent)
    const first = agent.send('go')
    await streaming
    agent.interrupt()
    const late = agent.send('late')
    const [firstOutcome, lateOutcome] = await Promise.all([first, late])

    expect(firstOutcome.status).toBe(ETurnStatus.Interrupted)
    expect(lateOutcome.status).toBe(ETurnStatus.Interrupted)

    const next = await agent.send('next-turn')

    expect(next.status).toBe(ETurnStatus.Completed)
    expect(textOf(model.requests[1])).toContain('next-turn')
    expect(textOf(model.requests[1])).not.toContain('late')
  })

  test('a send from the turn-end notice of an interrupted turn starts a fresh turn', async () => {
    const model = new ScriptedModel([
      { text: 'x'.repeat(60), streamMs: 600 },
      { text: 'fresh reply' },
    ])
    const agent = createAgent({ model })
    const statuses: ETurnStatus[] = []
    let freshDone: () => void = () => undefined
    const freshTurn = new Promise<void>((resolve) => {
      freshDone = resolve
    })
    agent.on('turn-end', (event) => {
      statuses.push(event.outcome.status)
      if (event.outcome.status === ETurnStatus.Interrupted) {
        void agent.send('after interrupt')
        return
      }
      freshDone()
    })

    const streaming = firstDelta(agent)
    const first = agent.send('go')
    await streaming
    agent.interrupt()
    const firstOutcome = await first
    await freshTurn

    expect(firstOutcome.status).toBe(ETurnStatus.Interrupted)
    expect(statuses).toEqual([ETurnStatus.Interrupted, ETurnStatus.Completed])
    expect(model.requests.length).toBe(2)
    expect(textOf(model.requests[1])).toContain('after interrupt')
  })
})
