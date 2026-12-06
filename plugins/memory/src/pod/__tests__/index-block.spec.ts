import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  EPinnedKey,
  EPinnedSlot,
  toEventId,
  toRunId,
  toThreadId,
  type EventDraft,
  type Hash,
  type RecordEvent,
} from '@dltech/atlas-core'
import { type PluginPodContext, type PodMemory } from '@dltech/atlas-plugin-sdk'

import { memoryIndexResource } from '../index-block'
import { memoryIndexHook } from '../index-hook'
import { memoryPod } from '..'
import { fakeMemory, rig } from './support'

const turnArgs = { threadId: toThreadId('t1'), projectDirectory: '/work' }

const draftsOf = async (ctx: Pick<PluginPodContext, 'view'>): Promise<readonly EventDraft[]> =>
  (await memoryIndexHook(ctx).run(turnArgs)).drafts ?? []

const rowOf = (patch: { name?: string; description?: string } = {}) => ({
  scope: 'global' as const,
  name: patch.name ?? 'dennis-prefers-bun',
  description: patch.description ?? 'The workspace runs on Bun',
  type: 'user' as const,
  body: 'Bun.',
})

let sequence = 0

const loadedOf = (value: unknown): RecordEvent => {
  sequence += 1
  return {
    id: toEventId(`t:${sequence}`),
    seq: sequence,
    threadId: toThreadId('t1'),
    runId: toRunId('r1'),
    depth: 0,
    at: '2026-11-21T10:00:00.000Z',
    epoch: 1,
    prevHash: 'a'.repeat(64) as Hash,
    type: 'resource-loaded',
    resource: memoryIndexResource.name,
    fingerprint: 'unknown:unarmed::/work',
    value,
  }
}

const logOf = (events: () => readonly RecordEvent[]) =>
  podLogOf({ views: hostViewsOf({ hostViews: [], resources: [] }), events })

const hostCtx = (args: { memory?: PodMemory; recorded: RecordEvent[] }): PluginPodContext => ({
  ...rig(args.memory).ctx,
  ...logOf(() => args.recorded),
})

const record = async (args: { memory: PodMemory; recorded: RecordEvent[] }): Promise<void> => {
  const value = await memoryIndexResource.load({
    ctx: hostCtx({ memory: args.memory, recorded: args.recorded }),
    directory: '/work',
  })
  args.recorded.push(loadedOf(value))
}

const render = async (args: { ctx: Pick<PluginPodContext, 'view'> }): Promise<string> => {
  const [draft] = await draftsOf(args.ctx)
  return draft?.type === 'context-loaded' ? draft.content : ''
}

describe('the memory index block', () => {
  it('is a resource the memory pod registers', () => {
    expect(memoryPod.resources?.map((resource) => resource.name)).toEqual(['memory-index'])
  })

  it('records the loaded index as a pinned context block', async () => {
    const memory = fakeMemory()
    await memory.port.write(rowOf())
    const recorded: RecordEvent[] = []
    await record({ memory: memory.port, recorded })
    const [draft] = await draftsOf(logOf(() => recorded))
    expect(draft).toMatchObject({
      type: 'context-loaded',
      slot: EPinnedSlot.MemoryIndex,
      key: EPinnedKey.MemoryIndex,
    })
    const text = draft?.type === 'context-loaded' ? draft.content : ''
    expect(text).toContain('### Project dennisofficial/atlas')
    expect(text).toContain('- dennis-prefers-bun — The workspace runs on Bun')
  })

  it('renders the same block however the control plane orders the entries', async () => {
    const memory = fakeMemory()
    await memory.port.write(rowOf())
    await memory.port.write(rowOf({ name: 'second', description: 'Second entry' }))
    const reversed: PodMemory = {
      ...memory.port,
      list: async () => {
        const listed = await memory.port.list()
        return { ...listed, memories: [...listed.memories].reverse() }
      },
    }
    const ordered: RecordEvent[] = []
    const backwards: RecordEvent[] = []
    await record({ memory: memory.port, recorded: ordered })
    await record({ memory: reversed, recorded: backwards })
    expect(await render({ ctx: logOf(() => backwards) })).toBe(
      await render({ ctx: logOf(() => ordered) }),
    )
  })

  it('renders the same block after the agent writes, edits and deletes', async () => {
    const memory = fakeMemory()
    await memory.port.write(rowOf())
    const recorded: RecordEvent[] = []
    await record({ memory: memory.port, recorded })
    const first = await render({ ctx: logOf(() => recorded) })

    await memory.port.write(rowOf({ name: 'second', description: 'Second entry' }))
    await memory.port.edit({
      scope: 'global',
      name: 'dennis-prefers-bun',
      old: 'Bun.',
      new: 'Bun, always.',
      revision: 1,
    })
    await memory.port.delete({ scope: 'global', name: 'second' })

    expect(await render({ ctx: logOf(() => recorded) })).toBe(first)
    expect(memory.calls).toEqual(['list'])
  })

  it('renders the recorded text on a fresh host without listing again', async () => {
    const memory = fakeMemory()
    await memory.port.write(rowOf())
    const recorded: RecordEvent[] = []
    await record({ memory: memory.port, recorded })
    const listed = await render({ ctx: logOf(() => recorded) })

    const fresh: PodMemory = {
      ...fakeMemory().port,
      list: async () => {
        throw new Error('a fresh host must render from the record')
      },
    }
    const freshCtx = hostCtx({ memory: fresh, recorded })
    expect(await render({ ctx: freshCtx })).toBe(listed)
  })

  it('records no block until a load is recorded, so the prompt never carries a pending failure', async () => {
    const recorded: RecordEvent[] = []
    expect(await draftsOf(logOf(() => recorded))).toEqual([])

    const failing: PodMemory = {
      ...fakeMemory().port,
      list: async () => {
        throw new Error('the control plane rejected the call (500): boom')
      },
    }
    const failed = record({ memory: failing, recorded })
    await expect(failed).rejects.toThrow('the control plane rejected the call (500): boom')
    expect(recorded).toEqual([])
    expect(await draftsOf(logOf(() => recorded))).toEqual([])

    const memory = fakeMemory()
    await memory.port.write(rowOf())
    await record({ memory: memory.port, recorded })
    const once = await render({ ctx: logOf(() => recorded) })
    expect(once).toContain('### Global')
    expect(once).toBe(await render({ ctx: logOf(() => recorded) }))
  })
})
