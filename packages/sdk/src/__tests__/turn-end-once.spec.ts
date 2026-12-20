import { describe, expect, test } from 'bun:test'

import { EStage } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import {
  createAgent,
  defineSdkPlugin,
  liveEvents,
  RuntimeBusyError,
  sqliteRuntime,
  type Agent,
  type AgentEvent,
} from '../index'
import type { AgentRuntime } from '../runtime'
import { endsOf, until } from './turn-end-fixture'

const joiningPlugin = (send: () => void) =>
  defineSdkPlugin({
    name: 'joining',
    hooks: () => ({
      afterTurn: [
        {
          name: 'joining.send',
          order: { stage: EStage.Observe, nudge: 0 },
          run: async () => {
            send()
            return {}
          },
        },
      ],
    }),
  })

describe('a message joined after the runner drained its inbox', () => {
  test('ends the turn once, and liveEvents sees the next real turn', async () => {
    let agent: Agent
    let joined: Promise<unknown> | undefined
    const plugin = joiningPlugin(() => {
      joined ??= agent.send('joined')
    })
    const model = new ScriptedModel([
      { text: 'the first answer' },
      { text: 'the joined answer' },
      { text: 'the third answer' },
    ])
    agent = createAgent({ model, plugins: [plugin], analytics: false })
    const ends = endsOf(agent)
    const finished: ETurnStatus[] = []
    const stream = (async () => {
      for await (const event of liveEvents(agent, { turns: 2 })) {
        const typed = event as AgentEvent
        if (typed.type === 'turn-end') finished.push(typed.outcome.status)
      }
    })()

    const first = await agent.send('go')
    await joined

    expect(first.text).toBe('the joined answer')
    expect(ends).toHaveLength(1)
    expect(JSON.stringify(model.requests[1]?.assembled)).toContain('joined')

    await agent.send('next')
    await stream

    expect(ends).toHaveLength(2)
    expect(finished).toHaveLength(2)
    expect(JSON.stringify(model.requests[2]?.assembled)).toContain('next')
  })
})

const failingClaim = (error: Error): AgentRuntime => ({
  kind: 'failing-claim',
  leaseMs: 1000,
  claim: async () => {
    throw error
  },
  load: async () => [],
  enqueue: async () => 0,
  close: async () => undefined,
})

describe('a runtime that refuses the claim', () => {
  test('reports a failed turn once when the backend fails', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'never runs' }]),
      runtime: failingClaim(new Error('claim failed')),
      analytics: false,
    })
    const ends = endsOf(agent)

    const error = await agent.send('go').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('claim failed')
    expect(ends).toHaveLength(1)
    expect(ends[0]).toMatchObject({ status: ETurnStatus.Failed, message: 'claim failed' })
  })

  test('treats RuntimeBusyError as admission rejection with no turn-end', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'never runs' }]),
      runtime: failingClaim(new RuntimeBusyError('thread-1')),
      analytics: false,
    })
    const ends = endsOf(agent)

    await expect(agent.send('go')).rejects.toBeInstanceOf(RuntimeBusyError)

    expect(ends).toHaveLength(0)
  })
})

describe('a turn started from the previous turn-end whose claim fails', () => {
  test('reports the second turn once as failed', async () => {
    const inner = sqliteRuntime(':memory:')
    let claims = 0
    const runtime: AgentRuntime = {
      kind: inner.kind,
      leaseMs: inner.leaseMs,
      claim: async (threadId) => {
        claims += 1
        if (claims > 1) throw new Error('chained claim failed')
        return inner.claim(threadId)
      },
      load: (threadId) => inner.load(threadId),
      enqueue: (args) => inner.enqueue(args),
      close: () => inner.close(),
    }
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'the first answer' }, { text: 'the chained answer' }]),
      runtime,
      analytics: false,
    })
    const ends = endsOf(agent)
    let next: Promise<unknown> | undefined
    agent.on('turn-end', () => {
      if (next !== undefined) return
      next = agent.send('chained').catch((error: unknown) => error)
    })

    try {
      await agent.send('go')
      await until(() => next !== undefined)

      expect(await next).toMatchObject({ message: 'chained claim failed' })
      expect(ends[0]?.status).toBe(ETurnStatus.Completed)
      expect(ends[1]).toMatchObject({
        status: ETurnStatus.Failed,
        message: 'chained claim failed',
      })
      expect(ends).toHaveLength(2)
    } finally {
      await runtime.close()
    }
  })
})

describe('a turn-end listener that throws', () => {
  test('does not turn one successful end into two', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done' }]),
      analytics: false,
    })
    const statuses: ETurnStatus[] = []
    let threw = false
    agent.on('turn-end', ({ outcome }) => {
      statuses.push(outcome.status)
      if (threw) return
      threw = true
      throw new Error('observer failed')
    })

    const result = await agent.send('go')

    expect(result.status).toBe(ETurnStatus.Completed)
    expect(statuses).toEqual([ETurnStatus.Completed])
  })
})
