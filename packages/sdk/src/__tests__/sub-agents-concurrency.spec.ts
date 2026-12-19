import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { ETurnStatus } from '@dltech/atlas-agent'

import { subAgentsPlugin } from '../sub-agents'
import {
  agentWith,
  anyText,
  gateOf,
  gatedAgents,
  noticeTextsOf,
  parentGateOf,
  spawnCall,
  toolResultsOf,
  turnWatcherOf,
  until,
  userTextsOf,
} from './sub-agents-rig'

describe('concurrent sub-agents', () => {
  test('two spawns in one step start both children before either ends', async () => {
    const gate = gateOf()
    gate.expect(2)
    const { agent, model, plugin, children } = gatedAgents({
      gate,
      parentSteps: [
        { calls: [spawnCall('s1', 'child one'), spawnCall('s2', 'child two')] },
        { text: 'parent done' },
        { text: 'after the notice' },
      ],
      children: [
        { needle: 'child one', answer: 'answer one' },
        { needle: 'child two', answer: 'answer two' },
      ],
    })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await gate.opened

    expect([...gate.started].sort()).toEqual(['child one', 'child two'])
    expect(gate.finished).toEqual([])
    expect(children.seen()).toHaveLength(2)

    gate.release('child one')
    gate.release('child two')
    await turns.next(2)

    expect(anyText(userTextsOf(model, 2), 'answer one')).toBe(true)
    expect(anyText(userTextsOf(model, 2), 'answer two')).toBe(true)
    await plugin.close()
  })

  test('the receipt comes back before a child ends', async () => {
    const gate = gateOf()
    const { agent, plugin } = gatedAgents({
      gate,
      parentSteps: [
        { calls: [spawnCall('s1', 'child one')] },
        { text: 'parent done' },
        { text: 'after the notice' },
      ],
      children: [{ needle: 'child one', answer: 'answer one' }],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const [result] = await toolResultsOf(agent, 'agent_spawn')
    const receipt = result?.output
    if (typeof receipt !== 'object' || receipt === null) throw new Error('expected a receipt')
    const { agentId, threadId } = receipt as { agentId: string; threadId: string }
    expect(agentId).toBe(threadId)
    expect(agentId.startsWith('sub-agent-')).toBe(true)
    expect(agentId.endsWith(':s1')).toBe(true)
    expect(gate.finished).toEqual([])

    await gate.opened
    gate.release('child one')
    await plugin.close()
  })

  test('a solo child wakes the idle parent with its final message', async () => {
    const gate = gateOf()
    const { agent, model, plugin } = gatedAgents({
      gate,
      parentSteps: [
        { calls: [spawnCall('s1', 'child one')] },
        { text: 'parent done' },
        { text: 'after the notice' },
      ],
      children: [{ needle: 'child one', answer: 'answer one' }],
    })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await gate.opened
    expect(turns.count()).toBe(1)
    gate.release('child one')
    await turns.next(2)

    expect(turns.count()).toBe(2)
    expect(anyText(await noticeTextsOf(agent), 'answer one')).toBe(true)
    expect(anyText(userTextsOf(model, 2), 'answer one')).toBe(true)
    await plugin.close()
  })

  test('a finished child shows up in a turn the parent already runs', async () => {
    const parentGate = parentGateOf()
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const plugin = subAgentsPlugin({ model: childModel })
    const { agent, model } = agentWith({
      parentSteps: [
        { calls: [spawnCall('s1', 'child one')] },
        { calls: [{ callId: 'hold', name: 'hold', input: {} }] },
        { text: 'after the notice' },
      ],
      plugins: [plugin],
      tools: { hold: parentGate.tool },
    })
    const turns = turnWatcherOf(agent)

    const pending = agent.send('go')
    await parentGate.arrived
    await until(() => childModel.requests.length === 1)
    await Bun.sleep(30)
    parentGate.release()
    await pending

    expect(turns.count()).toBe(1)
    expect(model.requests).toHaveLength(3)
    expect(anyText(userTextsOf(model, 2), 'child answer')).toBe(true)
    await plugin.close()
  })
})
