import { describe, expect, it } from 'bun:test'

import {
  EBeforeToolDecision,
  EStage,
  EToolEffect,
  toCallId,
  ToolDefinition,
  type BeforeTool,
  type RecordEvent,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession, THREAD_ID, type HolderRig } from './holder-rig'

const CALLS = ['c1', 'c2', 'c3', 'c4', 'c5'].map(toCallId)

const inputSchema = z.object({ id: z.string() })

const idOf = (input: unknown): string => inputSchema.parse(input).id

class ProbeRead extends ToolDefinition {
  readonly name = 'probe_read'
  readonly description = 'a parallel read'
  readonly effect = EToolEffect.Read
  readonly inputSchema = inputSchema
  override readonly isConcurrencySafe = (): boolean => true
  readonly ran: { id: string; markerDurable: boolean }[] = []

  constructor(
    private readonly args: {
      markerOf(callId: string): Promise<boolean>
      failing?: string | undefined
    },
  ) {
    super()
  }

  async invoke({ input }: ToolInvocation): Promise<ToolOutcome> {
    const id = idOf(input)
    this.ran.push({ id, markerDurable: await this.args.markerOf(id) })
    if (id === this.args.failing) throw new Error('this one broke')
    return { ok: true, output: id, modelText: id }
  }
}

const allEventsOf = async (rig: HolderRig): Promise<readonly RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 1000, visible: false }))
    .events

const runFive = async (args: {
  beforeTool?: BeforeTool | undefined
  failing?: string | undefined
  during?: ((given: { rig: HolderRig; tool: ProbeRead }) => Promise<void>) | undefined
}) => {
  const held: { rig: HolderRig | undefined } = { rig: undefined }
  const tool = new ProbeRead({
    failing: args.failing,
    markerOf: async (callId) => {
      if (held.rig === undefined) return false
      return (await allEventsOf(held.rig)).some(
        (event) => event.type === 'tool-dispatched' && event.callId === callId,
      )
    },
  })
  const rig = await makeRig({
    hostTools: [tool],
    script: [
      { calls: CALLS.map((id) => ({ callId: id, name: tool.name, input: { id } })) },
      { text: 'done' },
    ],
    ...(args.beforeTool === undefined
      ? {}
      : {
          hooks: {
            beforeTool: [
              {
                name: 'probe-hook',
                order: { stage: EStage.Policy, nudge: 0 },
                run: args.beforeTool,
              },
            ],
          },
        }),
  })
  held.rig = rig
  const commits: RecordEvent['type'][][] = []
  const append = rig.plane.append.bind(rig.plane)
  rig.plane.append = async (params) => {
    commits.push((params.events as readonly RecordEvent[]).map((event) => event.type))
    return await append(params)
  }

  await seedSession(rig)
  await rig.holder.start()
  await rig.post('read five')
  await rig.wake()
  await args.during?.({ rig, tool })
  const answered = await flushUntil({
    check: async () => (await allEventsOf(rig)).some((event) => event.type === 'assistant-said'),
    attempts: 400,
  })
  expect(answered).toBe(true)

  const events = await allEventsOf(rig)
  return {
    tool,
    events,
    commitsWith: (type: RecordEvent['type']) => commits.filter((types) => types.includes(type)),
  }
}

const allow: BeforeTool = async ({ call }) => ({
  decision: EBeforeToolDecision.Allow,
  input: call.input,
})

describe('five parallel calls of one step', () => {
  it('commit their start markers together, before any of them runs', async () => {
    const { tool, commitsWith } = await runFive({})

    expect(commitsWith('tool-dispatched')).toEqual([CALLS.map(() => 'tool-dispatched')])
    expect(tool.ran).toHaveLength(5)
    expect(tool.ran.every((run) => run.markerDurable)).toBe(true)
  })

  it('commit what their before-tool hooks decided together as well', async () => {
    const { commitsWith } = await runFive({ beforeTool: allow })

    expect(commitsWith('fact-recorded')).toContainEqual(CALLS.map(() => 'fact-recorded'))
    expect(commitsWith('tool-dispatched')).toHaveLength(1)
  })

  it('keep a denied call out of the shared markers and run the other four', async () => {
    const { tool, events } = await runFive({
      beforeTool: async (args) =>
        idOf(args.call.input) === 'c3'
          ? { decision: EBeforeToolDecision.Deny, reason: 'not this one' }
          : allow(args),
    })

    expect(tool.ran.map((run) => run.id)).toEqual(['c1', 'c2', 'c4', 'c5'])
    expect(
      events.flatMap((event) => (event.type === 'tool-dispatched' ? [event.callId] : [])),
    ).toEqual(CALLS.filter((callId) => callId !== 'c3'))
    expect(events.flatMap((event) => (event.type === 'tool-denied' ? [event.callId] : []))).toEqual(
      [toCallId('c3')],
    )
  })

  it('settle each on its own when one of them fails', async () => {
    const { events } = await runFive({ failing: 'c2' })

    const results = events.flatMap((event) =>
      event.type === 'tool-result' ? [[event.callId, event.error === undefined]] : [],
    )
    expect(Object.fromEntries(results)).toEqual({
      c1: true,
      c2: false,
      c3: true,
      c4: true,
      c5: true,
    })
  })

  it('do not wait for the slow before-tool hook of one of them', async () => {
    let release = (): void => {}
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    const { tool, commitsWith } = await runFive({
      beforeTool: async (args) => {
        if (idOf(args.call.input) === 'c1') await slow
        return await allow(args)
      },
      during: async ({ tool }) => {
        const others = await flushUntil({ check: () => tool.ran.length === 4, attempts: 400 })
        release()
        expect(others).toBe(true)
      },
    })

    expect(tool.ran.map((run) => run.id)).toEqual(['c2', 'c3', 'c4', 'c5', 'c1'])
    expect(commitsWith('tool-dispatched').map((types) => types.length)).toEqual([4, 1])
  })
})
