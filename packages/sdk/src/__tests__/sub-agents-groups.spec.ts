import { describe, expect, test } from 'bun:test'

import { subAgentsPlugin } from '../sub-agents'
import {
  agentWith,
  anyText,
  gateOf,
  gatedAgents,
  gatedSteps,
  noticeTextsOf,
  routedChildModel,
  settle,
  spawnCall,
  turnWatcherOf,
  userTextsOf,
} from './sub-agents-rig'

describe('grouped sub-agent endings', () => {
  test('a group of three gets one wake after the last child ends', async () => {
    const gate = gateOf()
    gate.expect(3)
    const { agent, model, plugin } = gatedAgents({
      gate,
      parentSteps: [
        {
          calls: [
            spawnCall('s1', 'child one'),
            spawnCall('s2', 'child two'),
            spawnCall('s3', 'child three'),
          ],
        },
        { text: 'parent done' },
        { text: 'after the group' },
      ],
      children: [
        { needle: 'child one', answer: 'answer one' },
        { needle: 'child two', answer: 'answer two' },
        { needle: 'child three', answer: 'answer three' },
      ],
    })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await gate.opened
    gate.release('child one')
    await settle()
    expect(turns.count()).toBe(1)
    gate.release('child three')
    await settle()
    expect(turns.count()).toBe(1)

    gate.release('child two')
    await turns.next(2)
    await settle()

    expect(turns.count()).toBe(2)
    const wake = userTextsOf(model, 2)
    expect(anyText(wake, 'answer one')).toBe(true)
    expect(anyText(wake, 'answer two')).toBe(true)
    expect(anyText(wake, 'answer three')).toBe(true)
    const notices = await noticeTextsOf(agent)
    expect(notices).toHaveLength(1)
    expect(notices[0]).toContain('3 sub-agents finished')
    await plugin.close()
  })

  test('a failed child wakes at once while its group still runs', async () => {
    const gate = gateOf()
    gate.expect(3)
    const children = routedChildModel([
      { needle: 'child one', steps: gatedSteps('one', 'answer one') },
      {
        needle: 'child two',
        steps: [
          { calls: [{ callId: 'g2', name: 'gate', input: { name: 'two' } }] },
          { throws: new Error('boom') },
        ],
      },
      { needle: 'child three', steps: gatedSteps('three', 'answer three') },
    ])
    const plugin = subAgentsPlugin({ model: children.model, tools: { gate: gate.tool } })
    const { agent, model } = agentWith({
      parentSteps: [
        {
          calls: [
            spawnCall('s1', 'child one'),
            spawnCall('s2', 'child two'),
            spawnCall('s3', 'child three'),
          ],
        },
        { text: 'parent done' },
        { text: 'after the failure' },
        { text: 'after the group' },
      ],
      plugins: [plugin],
    })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await gate.opened
    gate.release('two')
    await turns.next(2)

    const first = await noticeTextsOf(agent)
    expect(first).toHaveLength(1)
    expect(first[0]).toContain('failed: boom')
    expect(first[0]).not.toContain('answer one')

    gate.release('one')
    await settle()
    expect(turns.count()).toBe(2)
    gate.release('three')
    await turns.next(3)

    const all = await noticeTextsOf(agent)
    expect(all).toHaveLength(2)
    expect(all[1]).toContain('answer one')
    expect(all[1]).toContain('answer three')
    expect(anyText(userTextsOf(model, 3), 'answer one')).toBe(true)
    await plugin.close()
  })

  test('held endings show up in the next turn the user starts', async () => {
    const gate = gateOf()
    gate.expect(3)
    const { agent, model, plugin } = gatedAgents({
      gate,
      parentSteps: [
        {
          calls: [
            spawnCall('s1', 'child one'),
            spawnCall('s2', 'child two'),
            spawnCall('s3', 'child three'),
          ],
        },
        { text: 'parent done' },
        { text: 'follow-up turn' },
        { text: 'after the last child' },
      ],
      children: [
        { needle: 'child one', answer: 'answer one' },
        { needle: 'child two', answer: 'answer two' },
        { needle: 'child three', answer: 'answer three' },
      ],
    })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await gate.opened
    gate.release('child one')
    gate.release('child two')
    await settle()
    expect(turns.count()).toBe(1)
    expect(await noticeTextsOf(agent)).toEqual([])

    await agent.send('any news?')

    expect(turns.count()).toBe(2)
    expect(anyText(userTextsOf(model, 2), 'answer one')).toBe(true)
    expect(anyText(userTextsOf(model, 2), 'answer two')).toBe(true)
    const shown = await noticeTextsOf(agent)
    expect(shown).toHaveLength(1)
    expect(shown[0]).toContain('answer one')
    expect(shown[0]).toContain('answer two')

    gate.release('child three')
    await turns.next(3)
    await settle()

    const all = await noticeTextsOf(agent)
    expect(all).toHaveLength(2)
    expect(all[1]).toContain('answer three')
    expect(all[1]).not.toContain('answer one')
    await plugin.close()
  })
})

const twoGroupScenario = async (order: 'first' | 'second') => {
  const gate = gateOf()
  gate.expect(4)
  const children = routedChildModel([
    { needle: 'a one', steps: gatedSteps('a-one', 'answer a one') },
    { needle: 'a two', steps: gatedSteps('a-two', 'answer a two') },
    { needle: 'b one', steps: gatedSteps('b-one', 'answer b one') },
    { needle: 'b two', steps: gatedSteps('b-two', 'answer b two') },
  ])
  const plugin = subAgentsPlugin({ model: children.model, tools: { gate: gate.tool } })
  const { agent } = agentWith({
    parentSteps: [
      { calls: [spawnCall('a1', 'a one'), spawnCall('a2', 'a two')] },
      { text: 'first turn done' },
      { calls: [spawnCall('b1', 'b one'), spawnCall('b2', 'b two')] },
      { text: 'second turn done' },
      { text: 'first wake' },
      { text: 'second wake' },
    ],
    plugins: [plugin],
  })
  const turns = turnWatcherOf(agent)

  await agent.send('go')
  await agent.send('again')
  await gate.opened

  const [first, second] =
    order === 'first'
      ? [
          ['a-one', 'a-two'],
          ['b-one', 'b-two'],
        ]
      : [
          ['b-one', 'b-two'],
          ['a-one', 'a-two'],
        ]
  if (first === undefined || second === undefined) throw new Error('two releases are required')

  gate.release(first[0] ?? '')
  await settle()
  expect(turns.count()).toBe(2)
  gate.release(first[1] ?? '')
  await turns.next(3)
  await settle()
  expect(turns.count()).toBe(3)
  expect(await noticeTextsOf(agent)).toHaveLength(1)

  gate.release(second[0] ?? '')
  await settle()
  expect(turns.count()).toBe(3)
  gate.release(second[1] ?? '')
  await turns.next(4)
  await settle()

  expect(turns.count()).toBe(4)
  const notices = await noticeTextsOf(agent)
  expect(notices).toHaveLength(2)
  await plugin.close()
  return { notices }
}

test('each group wakes once when it ends, whichever group ends first', async () => {
  const { notices } = await twoGroupScenario('first')
  expect(notices[0]).toContain('answer a one')
  expect(notices[0]).toContain('answer a two')
  expect(notices[0]).not.toContain('answer b one')
  expect(notices[1]).toContain('answer b one')
  expect(notices[1]).toContain('answer b two')
})

test('a later group does not wait for an earlier group that still runs', async () => {
  const { notices } = await twoGroupScenario('second')
  expect(notices[0]).toContain('answer b one')
  expect(notices[0]).toContain('answer b two')
  expect(notices[0]).not.toContain('answer a one')
  expect(notices[1]).toContain('answer a one')
  expect(notices[1]).toContain('answer a two')
})
