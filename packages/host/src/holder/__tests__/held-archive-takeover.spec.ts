import { describe, expect, it } from 'bun:test'

import {
  EToolEffect,
  EStopCause,
  INBOX_KIND_STOP,
  stopCauseOf,
  ToolDefinition,
  type ModelPort,
  type RecordEvent,
  type ThreadId,
  type ToolOutcome,
} from '@dltech/atlas-core'
import {
  composePlugins,
  definePlugin,
  type Plugin,
  type PluginPodContext,
} from '@dltech/atlas-plugin-sdk'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { DRAIN_IN_FLIGHT_CAP_MS, DRAIN_STREAM_ABORT_CAP_MS } from '../drain-cap'
import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID } from './holder-rig'

const CHILD_BRIEF = 'ARCHIVE-CHILD-BRIEF stay up'
const SPAWN_PROBE = 'archive_spawn_probe'

const PARENT_SCRIPT: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: SPAWN_PROBE, input: {} }] },
  { text: 'parent waiting' },
]

type Rig = Awaited<ReturnType<typeof makeRig>>

class SpawnProbe extends ToolDefinition {
  readonly name: string = SPAWN_PROBE
  readonly description = 'spawn a sub-agent through the crew port'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({})

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  async invoke(): Promise<ToolOutcome> {
    const snapshot = await this.ctx.crew.spawn({
      agentType: 'general-purpose',
      intent: 'archive',
      prompt: CHILD_BRIEF,
    })
    return { ok: true, output: { agentId: snapshot.agentId }, modelText: 'spawned' }
  }
}

const probePlugin = (): Plugin =>
  definePlugin({
    name: 'archive-takeover-probe',
    events: [],
    views: [],
    commands: [],
    pod: {
      childDeny: [SPAWN_PROBE],
      tools: (ctx) => [new SpawnProbe(ctx)],
      prompts: [],
    },
    control: { hooks: [], commands: new Map() },
    client: { hooks: [] },
    transport: 'none',
  })

const isChild = (assembled: unknown): boolean => JSON.stringify(assembled).includes(CHILD_BRIEF)

const stalledChild = (): ModelPort => {
  const parent = new ScriptedModel(PARENT_SCRIPT)
  return {
    identity: parent.identity,
    step: async ({ assembled, tools, signal, onChunk }) => {
      if (isChild(assembled)) return new Promise<never>(() => undefined)
      return parent.step({
        assembled,
        tools,
        signal,
        ...(onChunk === undefined ? {} : { onChunk }),
      })
    },
  }
}

const countingModel = (calls: { child: number; parent: number }): ModelPort => {
  const parent = new ScriptedModel([{ text: 'the archived session must not run' }])
  return {
    identity: parent.identity,
    step: async ({ assembled, tools, signal, onChunk }) => {
      if (isChild(assembled)) {
        calls.child += 1
        throw new Error('the archived sub-agent must not resume')
      }
      calls.parent += 1
      return parent.step({
        assembled,
        tools,
        signal,
        ...(onChunk === undefined ? {} : { onChunk }),
      })
    },
  }
}

const eventsIn = async (args: { rig: Rig; threadId: ThreadId }): Promise<RecordEvent[]> =>
  (
    await args.rig.plane.readEvents({
      threadId: args.threadId,
      afterSeq: 0,
      limit: 1000,
      visible: false,
    })
  ).events

const spawnChild = async (rig: Rig): Promise<ThreadId> => {
  const spawned = await flushUntil({
    check: async () =>
      (await eventsIn({ rig, threadId: THREAD_ID })).some((e) => e.type === 'agent-spawned'),
    clock: rig.clock,
  })
  expect(spawned).toBe(true)
  const event = (await eventsIn({ rig, threadId: THREAD_ID })).find(
    (e) => e.type === 'agent-spawned',
  )
  if (event === undefined || event.type !== 'agent-spawned') throw new Error('no spawned child')
  return event.agentId as ThreadId
}

const drainPastCap = async (rig: Rig): Promise<void> => {
  const draining = rig.holder.drain()
  await rig.flush()
  rig.clock.advance(DRAIN_IN_FLIGHT_CAP_MS)
  await rig.flush()
  rig.clock.advance(DRAIN_STREAM_ABORT_CAP_MS)
  await draining
}

describe('a takeover of an archived session with an unfinished sub-agent', () => {
  it('adopts the child without resuming it and still releases the lease', async () => {
    const a = await makeRig({
      plugins: composePlugins([probePlugin()]),
      model: stalledChild,
    })
    await seedSession(a)
    await a.holder.start()
    await a.post('spawn one')
    await a.wake()
    const childId = await spawnChild(a)
    const stepping = await flushUntil({
      check: async () => (await eventsIn({ rig: a, threadId: childId })).length > 0,
      clock: a.clock,
    })
    expect(stepping).toBe(true)

    await drainPastCap(a)
    const beforeArchive = (await a.plane.currentLease({ sessionId: SESSION })).lease
    expect(beforeArchive.holderHostId).toBeNull()
    expect(beforeArchive.wantsHolder).toBe(true)

    await a.plane.setSessionArchived({
      sessionId: SESSION,
      archivedAt: new Date(a.clock.now()).toISOString(),
    })
    const stops = (await a.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })).filter(
      (entry) => entry.kind === INBOX_KIND_STOP && stopCauseOf(entry) === EStopCause.Archive,
    )
    expect(stops).toHaveLength(1)

    const calls = { child: 0, parent: 0 }
    const b = await makeRig({
      plane: a.plane,
      store: a.store,
      bus: a.bus,
      clock: a.clock,
      daemon: a.daemon,
      plugins: composePlugins([probePlugin()]),
      model: () => countingModel(calls),
    })
    await b.holder.start()
    await a.bus.wake(SESSION)

    const released = await flushUntil({
      check: async () => {
        const { lease } = await b.plane.currentLease({ sessionId: SESSION })
        return lease.holderHostId === null && !lease.wantsHolder
      },
      attempts: 200,
      clock: a.clock,
      advanceMs: 200,
    })
    expect(released).toBe(true)

    expect(calls.child).toBe(0)
    expect(calls.parent).toBe(0)
    const remainingStops = (
      await a.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })
    ).filter((entry) => entry.kind === INBOX_KIND_STOP)
    expect(remainingStops).toEqual([])
  }, 25_000)
})
