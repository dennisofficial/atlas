import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { subAgentsPlugin } from '../sub-agents'
import {
  anyText,
  gateOf,
  gatedAgents,
  gatedSteps,
  noticeTextsOf,
  routedChildModel,
  spawnCall,
  stepHookModel,
  toolResultsOf,
  turnWatcherOf,
  until,
  userTextsOf,
  yieldTicks,
} from './sub-agents-rig'

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 10))

const sweep = Array.from({ length: 81 }, (_value, index) => index)

describe('turn-end delivery race', () => {
  test('a child that ends as the turn closes still wakes the parent', async () => {
    for (const ticks of sweep) {
      const gate = gateOf()
      const children = routedChildModel([
        { needle: 'child one', steps: gatedSteps('child one', 'answer one') },
      ])
      const parent = stepHookModel({
        steps: [
          { calls: [spawnCall('s1', 'child one')] },
          { text: 'parent done' },
          { text: 'after the notice' },
          { text: 'spare' },
        ],
        onBeforeStep: async (index) => {
          if (index !== 1) return
          await gate.opened
          gate.release('child one')
          await yieldTicks(ticks)
        },
      })
      const plugin = subAgentsPlugin({ model: children.model, tools: { gate: gate.tool } })
      const agent = createAgent({ model: parent.model, plugins: [plugin], analytics: false })

      await agent.send('go')
      await until(() => parent.inner.requests.length >= 3)

      expect({ ticks, status: (await agent.status()).pendingInputs }).toEqual({
        ticks,
        status: 0,
      })
      expect({ ticks, requests: parent.inner.requests.length }).toEqual({ ticks, requests: 3 })
      await plugin.close()
    }
  })
})

describe('group wake while the turn finalizes', () => {
  test('a clean ending during finalization waits for its sibling', async () => {
    let held = 0
    for (const ticks of sweep) {
      const gate = gateOf()
      gate.expect(2)
      const children = routedChildModel([
        { needle: 'child one', steps: gatedSteps('one', 'answer one') },
        { needle: 'child two', steps: gatedSteps('two', 'answer two') },
      ])
      const parent = stepHookModel({
        steps: [
          { calls: [spawnCall('s1', 'child one'), spawnCall('s2', 'child two')] },
          { text: 'parent done' },
          { text: 'after the group' },
          { text: 'spare' },
        ],
        onBeforeStep: async (index) => {
          if (index !== 1) return
          await gate.opened
          gate.release('one')
          await yieldTicks(ticks)
        },
      })
      const plugin = subAgentsPlugin({ model: children.model, tools: { gate: gate.tool } })
      const agent = createAgent({ model: parent.model, plugins: [plugin], analytics: false })

      await agent.send('go')
      const requestsAtResolve = parent.inner.requests.length
      await flush()

      expect({ ticks, requestsAfterResolve: parent.inner.requests.length }).toEqual({
        ticks,
        requestsAfterResolve: requestsAtResolve,
      })

      const beforeSibling = await noticeTextsOf(agent)
      if (beforeSibling.length === 0) {
        held += 1
        gate.release('two')
        await until(() => parent.inner.requests.length > requestsAtResolve)
        await flush()
        const combined = await noticeTextsOf(agent)
        expect(combined).toHaveLength(1)
        expect(combined[0]).toContain('answer one')
        expect(combined[0]).toContain('answer two')
      } else {
        gate.release('two')
        await until(() => parent.inner.requests.length > requestsAtResolve)
      }
      await plugin.close()
    }
    expect(held).toBeGreaterThan(0)
  })
})

describe('one plugin instance across agents', () => {
  test('each agent gets its own endings', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const plugin = subAgentsPlugin({ model: childModel })
    const modelA = new ScriptedModel([{ text: 'A done' }, { text: 'A notice' }])
    const modelB = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'B done' },
      { text: 'B after the notice' },
    ])
    const a = createAgent({ model: modelA, plugins: [plugin], analytics: false })
    const b = createAgent({ model: modelB, plugins: [plugin], analytics: false })
    const turnsA = turnWatcherOf(a)
    const turnsB = turnWatcherOf(b)

    await a.send('hello')
    await b.send('go')
    await until(() => turnsB.count() >= 2)

    expect(anyText(await noticeTextsOf(b), 'child answer')).toBe(true)
    expect(await noticeTextsOf(a)).toEqual([])
    expect(turnsA.count()).toBe(1)
    await plugin.close()
  })
})

describe('close is terminal', () => {
  test('a spawn after close refuses and starts nothing', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const plugin = subAgentsPlugin({ model: childModel })
    const model = new ScriptedModel([
      { text: 'before close' },
      { calls: [spawnCall('s1', 'should not run')] },
      { text: 'after the refusal' },
    ])
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    await agent.send('hello')
    await plugin.close()
    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const [result] = await toolResultsOf(agent, 'agent_spawn')
    expect(result?.error?.message ?? '').toContain('closed')
    expect(childModel.requests).toHaveLength(0)

    const later = createAgent({
      model: new ScriptedModel([
        { calls: [spawnCall('s2', 'later')] },
        { text: 'after the refusal' },
      ]),
      plugins: [plugin],
      analytics: false,
    })
    await later.send('go')
    const [laterResult] = await toolResultsOf(later, 'agent_spawn')
    expect(laterResult?.error?.message ?? '').toContain('closed')
    expect(childModel.requests).toHaveLength(0)
  })

  test('close clears held endings so a later turn flushes nothing', async () => {
    const gate = gateOf()
    gate.expect(2)
    const { agent, model, plugin } = gatedAgents({
      gate,
      parentSteps: [
        { calls: [spawnCall('s1', 'child one'), spawnCall('s2', 'child two')] },
        { text: 'parent done' },
        { text: 'a later turn' },
      ],
      children: [
        { needle: 'child one', answer: 'answer one' },
        { needle: 'child two', answer: 'answer two' },
      ],
    })

    await agent.send('go')
    await gate.opened
    gate.release('child one')
    await flush()
    expect(await noticeTextsOf(agent)).toEqual([])

    await plugin.close()
    gate.release('child two')
    await flush()
    expect(await noticeTextsOf(agent)).toEqual([])

    await agent.send('any news?')
    await flush()
    expect(await noticeTextsOf(agent)).toEqual([])
    expect(anyText(userTextsOf(model, 2), 'answer one')).toBe(false)
  })
})
