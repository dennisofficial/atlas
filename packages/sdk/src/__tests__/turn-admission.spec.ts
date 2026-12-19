import { describe, expect, test } from 'bun:test'

import { ELane, type HookRegistrations, type ModelPort } from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { EToolApproval } from '../approvals'
import {
  SdkOutputError,
  FINAL_ANSWER_TOOL_NAME,
  createAgent,
  defineSdkPlugin,
  sqliteRuntime,
} from '../index'
import type { SdkPodContext } from '../plugins'
import type { SendInput } from '../types'
import { subAgentsPlugin } from '../sub-agents'
import {
  agentWith,
  anyText,
  gateOf,
  gatedSteps,
  parentGateOf,
  routedChildModel,
  spawnCall,
  turnWatcherOf,
  until,
  userTextsOf,
} from './sub-agents-rig'

const noticeOf = (text: string): SendInput => ({ lane: ELane.Notice, from: 'test', text })

const captureContext = () => {
  let captured: SdkPodContext | undefined
  const plugin = defineSdkPlugin({
    name: 'capture-context',
    hooks: (ctx: SdkPodContext): HookRegistrations => {
      captured = ctx
      return {}
    },
  })
  const ctx = (): SdkPodContext => {
    if (captured === undefined) throw new Error('the plugin context was not captured')
    return captured
  }
  return { plugin, ctx }
}

const deliverThenFailModel = (ctx: () => SdkPodContext) => {
  const inner = new ScriptedModel([{ text: 'after the notice' }])
  const seen: string[] = []
  let thrown = false
  let delivered = false
  const model: ModelPort = {
    identity: inner.identity,
    traits: () => ({}),
    step: async (args) => {
      if (delivered) {
        seen.push(JSON.stringify(args.assembled))
        return inner.step(args)
      }
      delivered = true
      await ctx().deliver?.(noticeOf('late notice'))
      if (thrown) {
        seen.push(JSON.stringify(args.assembled))
        return inner.step(args)
      }
      thrown = true
      throw new Error('boom')
    },
  }
  return { model, seen }
}

describe('a notice admitted during a turn that throws', () => {
  test('is read by one follow-up turn and leaves nothing pending', async () => {
    const { plugin, ctx } = captureContext()
    const { model, seen } = deliverThenFailModel(ctx)
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    await agent.send('go').catch(() => undefined)
    await until(() => seen.length >= 1)

    expect((await agent.status()).pendingInputs).toBe(0)
    expect(seen[0]).toContain('late notice')
    expect(seen).toHaveLength(1)
  })
})

describe('an operator send after a rejected sealed turn', () => {
  test('starts the next turn instead of being lost', async () => {
    const output = z.object({ ok: z.boolean() })
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: FINAL_ANSWER_TOOL_NAME, input: { ok: 'not a boolean' } }] },
      { calls: [{ callId: 'c2', name: FINAL_ANSWER_TOOL_NAME, input: { ok: true } }] },
    ])
    const agent = createAgent({ model, output, outputRetries: 0, analytics: false })

    await expect(agent.send('go')).rejects.toThrow(SdkOutputError)
    const next = await agent.send('next')

    expect(next.status).toBe(ETurnStatus.Completed)
    expect(next.output).toEqual({ ok: true })
    expect(JSON.stringify(model.requests[1]?.assembled)).toContain('next')
  })
})

describe('endings for two solo groups while the parent is in a gated tool', () => {
  test('both endings land in the parent next model request, with no extra wake', async () => {
    const childGate = gateOf()
    childGate.expect(2)
    const children = routedChildModel([
      { needle: 'child one', steps: gatedSteps('one', 'answer one') },
      { needle: 'child two', steps: gatedSteps('two', 'answer two') },
    ])
    const parentGate = parentGateOf()
    const plugin = subAgentsPlugin({ model: children.model, tools: { gate: childGate.tool } })
    const { agent, model } = agentWith({
      parentSteps: [
        { calls: [spawnCall('s1', 'child one')] },
        { calls: [spawnCall('s2', 'child two')] },
        { calls: [{ callId: 'hold', name: 'hold', input: {} }] },
        { text: 'after the notices' },
      ],
      plugins: [plugin],
      tools: { hold: parentGate.tool },
    })
    const turns = turnWatcherOf(agent)

    const run = agent.send('go')
    await parentGate.arrived
    await until(() => children.seen().length === 2)
    childGate.release('one')
    await until(() => childGate.finished.includes('one'))
    childGate.release('two')
    await until(() => childGate.finished.includes('two'))
    expect(turns.count()).toBe(0)

    parentGate.release()
    await run

    expect(turns.count()).toBe(1)
    expect(model.requests).toHaveLength(4)
    expect(anyText(userTextsOf(model, 3), 'answer one')).toBe(true)
    expect(anyText(userTextsOf(model, 3), 'answer two')).toBe(true)
    await plugin.close()
  })
})

describe('a durable runtime', () => {
  test('never claims a join into the running turn', async () => {
    const { plugin, ctx } = captureContext()
    const parentGate = parentGateOf()
    const runtime = sqliteRuntime(':memory:')
    const model = new ScriptedModel([
      { calls: [{ callId: 'hold', name: 'hold', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({
      model,
      runtime,
      plugins: [plugin],
      tools: { hold: parentGate.tool },
      analytics: false,
    })
    try {
      const run = agent.send('go')
      await parentGate.arrived
      expect(await ctx().deliverIntoRunning?.(noticeOf('held'))).toBe(false)
      parentGate.release()
      await run
    } finally {
      await runtime.close()
    }
  })

  test('an in-memory turn claims a join while it runs', async () => {
    const { plugin, ctx } = captureContext()
    const parentGate = parentGateOf()
    const model = new ScriptedModel([
      { calls: [{ callId: 'hold', name: 'hold', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({
      model,
      plugins: [plugin],
      tools: { hold: parentGate.tool },
      analytics: false,
    })
    const run = agent.send('go')
    await parentGate.arrived
    expect(await ctx().deliverIntoRunning?.(noticeOf('joined'))).toBe(true)
    parentGate.release()
    await run
  })
})

describe('notices admitted while a paused turn settles', () => {
  const offsets = Array.from({ length: 45 }, (_, index) => index)

  for (const offset of offsets) {
    test(`offset ${offset} reads both notices in arrival order and leaves nothing pending`, async () => {
      const { plugin, ctx } = captureContext()
      const model = new ScriptedModel([
        { calls: [{ callId: 'ask', name: 'ask', input: {} }] },
        { text: 'done' },
      ])
      const agent = createAgent({
        model,
        plugins: [plugin],
        tools: {
          ask: tool({ description: 'ask', inputSchema: z.object({}), execute: () => 'ok' }),
        },
        toolApproval: EToolApproval.UserApproval,
        analytics: false,
      })
      let delivered = false
      agent.on('turn-end', () => {
        if (delivered) return
        delivered = true
        void ctx().deliver?.(noticeOf('notice-one'))
        let deliverSecond: () => void = () => {
          void ctx().deliver?.(noticeOf('notice-two'))
        }
        for (let index = 0; index < offset; index += 1) {
          const next = deliverSecond
          deliverSecond = () => {
            queueMicrotask(next)
          }
        }
        queueMicrotask(deliverSecond)
      })

      const paused = await agent.send('go')
      expect(paused.status).toBe(ETurnStatus.Paused)
      await new Promise((resolve) => setTimeout(resolve, 2))
      expect((await agent.status()).pendingInputs).toBe(2)

      const answered = await agent.respondToApproval({ callId: 'ask', approved: true })
      expect(answered.status).toBe(ETurnStatus.Completed)

      expect(model.requests).toHaveLength(2)
      const assembled = JSON.stringify(model.requests[1]?.assembled)
      const first = assembled.indexOf('notice-one')
      const second = assembled.indexOf('notice-two')
      expect(first).toBeGreaterThanOrEqual(0)
      expect(second).toBeGreaterThan(first)
      expect((await agent.status()).pendingInputs).toBe(0)
    })
  }
})

describe('discarded agents', () => {
  test('are collectable once their children end', async () => {
    const plugin = subAgentsPlugin({ model: () => new ScriptedModel([{ text: 'child answer' }]) })
    const refs: WeakRef<ScriptedModel>[] = []

    for (let index = 0; index < 20; index += 1) {
      const model = new ScriptedModel([
        { calls: [spawnCall(`s${index}`, 'do the task')] },
        { text: 'spawned' },
        { text: 'after the notice' },
      ])
      refs.push(new WeakRef(model))
      const agent = createAgent({ model, plugins: [plugin], analytics: false })
      const turns = turnWatcherOf(agent)
      await agent.send('go')
      await turns.next(2)
    }

    await Bun.sleep(50)
    for (let round = 0; round < 20; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      Bun.gc(true)
    }
    expect(refs.filter((ref) => ref.deref() !== undefined).length).toBeLessThanOrEqual(4)
    await plugin.close()
  })
})
