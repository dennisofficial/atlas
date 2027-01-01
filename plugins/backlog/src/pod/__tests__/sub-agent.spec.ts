import { describe, expect, it } from 'bun:test'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { fakeBacklog, invoke, rig, textOf, toolOf } from './support'

const childOf = (ctx: PluginPodContext): PluginPodContext => ({
  ...ctx,
  subAgent: { agentId: 'agent-1', appendToParent: async () => undefined },
})

const ask = {
  action: 'ask',
  item: 12,
  question: 'Delete the old path?',
  options: ['Delete it', 'Keep it'],
  recommended: 'Delete it',
  why: 'nothing calls it',
}

describe('the backlog tool in a sub-agent', () => {
  it('passes every action on to the port', async () => {
    const fake = fakeBacklog()
    const ctx = childOf(rig(fake.port).ctx)
    for (const input of [
      { action: 'list' },
      { action: 'read', item: 12 },
      { action: 'add', title: 'a', problem: 'b' },
      { action: 'update', item: 12, title: 'a' },
      { action: 'claim', item: 12, area: ['src'] },
      { action: 'release', item: 12 },
      ask,
    ]) {
      expect((await invoke({ ctx, input })).ok).toBe(true)
    }

    expect(fake.calls.map((call) => call.action)).toEqual([
      'list',
      'read',
      'add',
      'update',
      'claim',
      'release',
      'ask',
    ])
  })

  it('ask says that the answer goes to the main thread, not to the sub-agent', async () => {
    const text = textOf(await invoke({ ctx: childOf(rig().ctx), input: ask }))

    expect(text).toContain('the main thread of this session as a message, not to you')
    expect(text).toContain('give your final answer and name the question')
    expect(text).toContain('Do not poll')
    expect(text).not.toContain('end your turn')
  })

  it('ask keeps the main thread text for the main thread', async () => {
    const text = textOf(await invoke({ ctx: rig().ctx, input: ask }))

    expect(text).toContain('the main thread of this session as a message.')
    expect(text).toContain('end your turn')
    expect(text).not.toContain('not to you')
  })

  it('says that numbers stay and that claims show who works where', () => {
    const { description } = toolOf(rig().ctx)

    expect(description).toContain('never changes')
    expect(description).toContain('who holds an item and which files')
    expect(description).toContain('before you start work')
  })
})
