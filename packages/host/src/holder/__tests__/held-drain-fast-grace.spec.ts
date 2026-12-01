import { describe, expect, it } from 'bun:test'

import {
  EFinishReason,
  EToolEffect,
  ModelPort,
  ToolDefinition,
  toCallId,
  type ModelStepResult,
  type RecordEvent,
  type ToolOutcome,
} from '@dltech/atlas-core'
import {
  composePlugins,
  definePlugin,
  type Plugin,
  type PluginPodContext,
} from '@dltech/atlas-plugin-sdk'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { LogPort } from '@dltech/atlas-observability'
import { z } from 'zod'

import {
  DRAIN_HANDOFF_BUDGET_MS,
  DRAIN_IN_FLIGHT_CAP_MS,
  LEASE_HAND_BACK_MARGIN_MS,
  DRAIN_STREAM_ABORT_CAP_MS,
} from '../drain-cap'
import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const FAST_MODEL_GRACE_MS = 1_000
const PARTIAL_TEXT = 'partial answer'
const CHILD_BRIEF = 'FAST-GRACE-BRIEF wait in the pod'
const SPAWN_PROBE = 'fast_grace_spawn'

const partial = (): ModelStepResult => ({
  parts: [{ type: 'text', text: PARTIAL_TEXT }],
  toolCalls: [],
  finishReason: EFinishReason.Stop,
})

class PartialOnAbortModel extends ModelPort {
  readonly identity = { id: 'partial-on-abort', modelId: 'partial-on-abort-1' }
  started = 0

  step: ModelPort['step'] = (args: { signal: AbortSignal }) => {
    this.started += 1
    return new Promise<ModelStepResult>((resolve) => {
      args.signal.addEventListener('abort', () => resolve(partial()))
    })
  }
}

class ToolThenHangingModel extends ModelPort {
  readonly identity = { id: 'tool-then-hanging', modelId: 'tool-then-hanging-1' }
  started = 0

  step: ModelPort['step'] = (args: { signal: AbortSignal }) => {
    this.started += 1
    if (this.started === 1) {
      return Promise.resolve({
        parts: [],
        toolCalls: [{ callId: toCallId('call-1'), name: 'bash', input: { command: 'echo one' } }],
        finishReason: EFinishReason.ToolCalls,
      })
    }
    return new Promise<ModelStepResult>((resolve) => {
      args.signal.addEventListener('abort', () => resolve(partial()))
    })
  }
}

class MemoryLog extends LogPort {
  readonly entries: { source: unknown; message: string }[] = []
  record(entry: Parameters<LogPort['record']>[0]): void {
    this.entries.push({ source: entry.source, message: entry.message })
  }
}

const eventsIn = async (args: {
  rig: HolderRig
  threadId: typeof THREAD_ID
}): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  let afterSeq = 0
  for (;;) {
    const page = await args.rig.plane.readEvents({
      threadId: args.threadId,
      afterSeq,
      limit: 1_000,
      visible: false,
    })
    events.push(...page.events)
    if (page.next === undefined) return events
    afterSeq = page.next
  }
}

const repliesOf = (events: readonly RecordEvent[]) =>
  events.flatMap((event) =>
    event.type === 'assistant-said'
      ? [
          {
            text: event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(''),
            interrupted: event.interrupted,
            aborted: event.aborted,
          },
        ]
      : [],
  )

const drainWithinGrace = async (args: {
  rig: HolderRig
  whileDraining?: () => Promise<unknown>
}): Promise<{ handedBack: boolean; atGrace: boolean }> => {
  let drained = false
  const draining = args.rig.holder.drain().then(() => {
    drained = true
  })
  await args.rig.flush()
  if (drained) throw new Error('the drain handed back before the waiting input arrived')
  await args.whileDraining?.()
  args.rig.clock.advance(FAST_MODEL_GRACE_MS)
  await args.rig.flush()
  const atGrace = drained
  if (!atGrace) {
    args.rig.clock.advance(DRAIN_STREAM_ABORT_CAP_MS)
    await args.rig.flush()
  }
  if (drained) await draining
  return { handedBack: drained, atGrace }
}

const capsOf = (log: MemoryLog) =>
  log.entries.filter((entry) => entry.source === 'holder.drain').map((entry) => entry.message)

const sharePlane = (args: { rig: HolderRig; script: readonly ScriptedModelStep[] }) =>
  makeRig({
    plane: args.rig.plane,
    store: args.rig.store,
    bus: args.rig.bus,
    clock: args.rig.clock,
    daemon: args.rig.daemon,
    script: args.script,
  })

class SpawnProbe extends ToolDefinition {
  readonly name = SPAWN_PROBE
  readonly description = 'spawn a sub-agent through the crew port'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({})

  constructor(
    private readonly args: { ctx: PluginPodContext; spawned: { agentId: string | undefined } },
  ) {
    super()
  }

  async invoke(): Promise<ToolOutcome> {
    const snapshot = await this.args.ctx.crew.spawn({
      agentType: 'general-purpose',
      intent: 'drain',
      prompt: CHILD_BRIEF,
    })
    this.args.spawned.agentId = snapshot.agentId
    return { ok: true, output: { agentId: snapshot.agentId }, modelText: 'spawned' }
  }
}

const probePlugin = (spawned: { agentId: string | undefined }): Plugin =>
  definePlugin({
    name: 'fast-grace-probe',
    events: [],
    views: [],
    commands: [],
    pod: {
      childDeny: [SPAWN_PROBE],
      tools: (ctx) => [new SpawnProbe({ ctx, spawned })],
      prompts: [],
    },
    control: { hooks: [], commands: new Map() },
    client: { hooks: [] },
    transport: 'none',
  })

const isChild = (assembled: unknown): boolean => JSON.stringify(assembled).includes(CHILD_BRIEF)

const splitModel = (args: { parent: ModelPort; child: ModelPort }): ModelPort => ({
  identity: args.parent.identity,
  step: async ({ assembled, tools, signal, onChunk }) => {
    const step = { assembled, tools, signal, ...(onChunk === undefined ? {} : { onChunk }) }
    return isChild(assembled) ? args.child.step(step) : args.parent.step(step)
  },
})

describe('draining past the fast model grace', () => {
  it('hands back after 1s with the main stream unsettled, and the next holder consumes waiting input once', async () => {
    const model = new ToolThenHangingModel()
    const log = new MemoryLog()
    const a = await makeRig({ model: () => model, log })
    await seedSession(a)
    await a.holder.start()
    await a.post('first')
    await a.wake()
    expect(await flushUntil({ check: () => model.started >= 2 })).toBe(true)
    expect(a.daemon.runCount()).toBe(1)

    expect(await drainWithinGrace({ rig: a, whileDraining: () => a.post('second') })).toEqual({
      handedBack: true,
      atGrace: true,
    })
    expect(capsOf(log).join('\n')).toContain('drain cap')

    const b = await sharePlane({ rig: a, script: [{ text: 'b answered' }] })
    await b.holder.start()
    await b.wake()

    const consumed = await flushUntil({
      check: async () =>
        repliesOf(await eventsIn({ rig: a, threadId: THREAD_ID })).some(
          (reply) => reply.text === 'b answered',
        ),
      clock: a.clock,
      advanceMs: 5_000,
    })
    expect(consumed).toBe(true)
    const events = await eventsIn({ rig: a, threadId: THREAD_ID })
    expect(repliesOf(events).map((reply) => reply.text)).toEqual([PARTIAL_TEXT, 'b answered'])
    expect(events.flatMap((event) => (event.type === 'user-said' ? [event.text] : []))).toEqual([
      'first',
      'second',
    ])
    expect(events.filter((event) => event.type === 'tool-dispatched')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'tool-result')).toHaveLength(1)
    expect(a.daemon.runCount()).toBe(1)
  }, 25_000)

  it('hands back after 1s with a child stream unsettled, cutting it as a handoff reply', async () => {
    const child = new PartialOnAbortModel()
    const log = new MemoryLog()
    const spawned: { agentId: string | undefined } = { agentId: undefined }
    const a = await makeRig({
      plugins: composePlugins([probePlugin(spawned)]),
      log,
      model: () =>
        splitModel({
          parent: new ScriptedModel([
            { calls: [{ callId: 'p1', name: SPAWN_PROBE, input: {} }] },
            { text: 'parent waiting' },
          ]),
          child,
        }),
    })
    await seedSession(a)
    await a.holder.start()
    await a.post('spawn one')
    await a.wake()
    expect(await flushUntil({ check: () => spawned.agentId !== undefined })).toBe(true)
    expect(await flushUntil({ check: () => child.started > 0, clock: a.clock })).toBe(true)

    expect(await drainWithinGrace({ rig: a })).toEqual({ handedBack: true, atGrace: true })
    expect(capsOf(log).join('\n')).toContain('past the drain cap')

    const childId = spawned.agentId as typeof THREAD_ID
    expect(repliesOf(await eventsIn({ rig: a, threadId: childId }))).toEqual([
      { text: PARTIAL_TEXT, interrupted: true, aborted: 'handoff' },
    ])
    const { lease } = await a.plane.currentLease({ sessionId: SESSION })
    expect(lease.holderHostId).toBeNull()
  }, 25_000)

  it('keeps the 1s model grace and the 260s durability cleanup budget apart', () => {
    expect(DRAIN_IN_FLIGHT_CAP_MS).toBe(1_000)
    expect(DRAIN_STREAM_ABORT_CAP_MS).toBe(10_000)
    expect(DRAIN_HANDOFF_BUDGET_MS).toBe(260_000)
    expect(DRAIN_HANDOFF_BUDGET_MS).toBeGreaterThan(
      LEASE_HAND_BACK_MARGIN_MS + DRAIN_IN_FLIGHT_CAP_MS,
    )
  })
})
