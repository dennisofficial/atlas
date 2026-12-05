import { expect } from 'bun:test'

import { EShellEndCause } from '@dltech/atlas-core'

import type { HostKnobs, HostProcess, ReadEvent } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const PROMPT = `SUBAGENT-SHELL-WAIT-${RUN} start a sub-agent that waits for its background shell`
const BRIEF = `SHELL-WAIT-BRIEF-${RUN} start the gated job in the background and end your turn`
const CHILD_WAITING = `CHILD-WAITING-${RUN}`
const CHILD_FINAL = `CHILD-FINAL-${RUN}`
const PARENT_SAW = `PARENT-SAW-${RUN}`
const INTENT = 'shell-wait'

const KNOBS: HostKnobs = { plugins: true }

const threadEventsOf = async (args: {
  ctx: HandoffContext
  threadId: string
}): Promise<ReadEvent[]> => {
  const page = await args.ctx.rig.plane.readEvents({
    threadId: args.threadId,
    afterSeq: 0,
    limit: 1_000,
    visible: false,
  })
  return page.events.map((row) => ({ seq: row.seq, type: row.type, event: row }))
}

const parentEvents = (ctx: HandoffContext): Promise<ReadEvent[]> =>
  threadEventsOf({ ctx, threadId: ctx.threadId })

const childIdOf = (events: readonly ReadEvent[]): string | undefined => {
  const spawn = events.find(
    (row) => row.type === 'agent-spawned' && (row.event as { intent?: string }).intent === INTENT,
  )
  return spawn === undefined ? undefined : (spawn.event as { agentId: string }).agentId
}

const childEventsOf = async (ctx: HandoffContext): Promise<ReadEvent[]> => {
  const childId = childIdOf(await parentEvents(ctx))
  return childId === undefined ? [] : threadEventsOf({ ctx, threadId: childId })
}

const rowsOf = (events: readonly ReadEvent[], type: string): ReadEvent[] =>
  events.filter((row) => row.type === type)

const saidCount = (events: readonly ReadEvent[], text: string): number =>
  rowsOf(events, 'assistant-said').filter((row) => JSON.stringify(row.event).includes(text)).length

const childEndings = async (ctx: HandoffContext): Promise<ReadEvent[]> => {
  const events = await parentEvents(ctx)
  const childId = childIdOf(events)
  return rowsOf(events, 'agent-ended').filter(
    (row) => (row.event as { agentId?: string }).agentId === childId,
  )
}

const untilChildEnded = async (ctx: HandoffContext): Promise<void> =>
  waitUntil({
    what: 'the sub-agent to wake on its shell ending and report once',
    check: async () => (await childEndings(ctx)).length > 0,
    timeoutMs: 60_000,
  })

const expectOneWakeAndOneEnding = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> => {
  const child = await childEventsOf(ctx)
  expect(rowsOf(child, 'background-shell-started')).toHaveLength(1)
  expect(rowsOf(child, 'background-shell-ended')).toHaveLength(1)
  expect(saidCount(child, CHILD_FINAL)).toBe(1)
  const endings = await childEndings(ctx)
  expect(endings).toHaveLength(1)
  expect(endings[0]?.event).toMatchObject({ status: 'finished', prose: CHILD_FINAL })
  return child
}

describeHandoff({
  name: 'a sub-agent that waits for its background shell after its turn ended',
  prompt: PROMPT,
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return {
      [`${sessionId}#${BRIEF}@host-b`]: [{ text: CHILD_FINAL }],
      [`${sessionId}#${PROMPT}@host-b`]: [{ text: PARENT_SAW }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    const started = ctx.path('started')
    const runs = ctx.path('runs')
    const gate = ctx.gate('gate')
    const command = `touch ${started}; echo run >> ${runs}; cat ${gate}; echo done`
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [`${ctx.sessionId}#${PROMPT}@host-a`]: [
          {
            calls: [
              {
                callId: 's1',
                name: 'agent_spawn',
                input: { agentType: 'general-purpose', intent: INTENT, brief: BRIEF },
              },
            ],
          },
          { text: 'sub-agent started' },
        ],
        [`${ctx.sessionId}#${BRIEF}@host-a`]: [
          {
            calls: [
              {
                callId: 'bg1',
                name: 'bash',
                input: { description: 'wait for the gate', command, background: true },
              },
            ],
          },
          { text: CHILD_WAITING },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await ctx.waitFor('started', 30_000)
    await waitUntil({
      what: 'the sub-agent to end its turn with only its shell left open',
      check: async () => saidCount(await childEventsOf(ctx), CHILD_WAITING) === 1,
    })
    return hostA
  },

  async inFlight(ctx) {
    const child = await childEventsOf(ctx)
    expect(rowsOf(child, 'background-shell-started')).toHaveLength(1)
    expect(rowsOf(child, 'background-shell-ended')).toHaveLength(0)
    expect(await childEndings(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    await untilChildEnded(ctx)
    await expectOneWakeAndOneEnding(ctx)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await untilChildEnded(ctx)
    const child = await expectOneWakeAndOneEnding(ctx)
    expect(rowsOf(child, 'background-shell-ended')[0]?.event).toMatchObject({
      cause: EShellEndCause.PodRestarted,
    })
  },
})
