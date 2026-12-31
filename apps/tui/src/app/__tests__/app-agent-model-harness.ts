import { mintEvents, headOf } from '@dltech/atlas-client/stream-fixture'
import {
  EAgentStart,
  EAgentStatus,
  EEffort,
  toThreadId,
  type AgentModel,
  type RecordEvent,
} from '@dltech/atlas-core'

import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { openSession, SESSION_ID, WITHIN, type Mounted } from './app-next-harness'

export const AGENT_ID = toThreadId('agent-1')

export const SECOND_AGENT_ID = toThreadId('agent-2')

export const ON_CHILD = 'back to main agent'

export const MAIN_MODEL = 'claude-sonnet-4-5'

export const MAIN_READING = '100.0k 50%'

export const CHILD_READING = '40.0k 20%'

export const OPUS: AgentModel = {
  ref: 'anthropic/claude-opus-5-5',
  label: 'Claude Opus 5.5',
  effort: EEffort.Low,
  fast: false,
}

export const SONNET: AgentModel = {
  ref: 'anthropic/claude-sonnet-4-5',
  label: 'Claude Sonnet 4.5',
  effort: EEffort.Low,
  fast: false,
}

const readingBody = (used: number) => ({
  type: 'assistant-said' as const,
  parts: [{ type: 'text' as const, text: 'measured' }],
  usage: {
    inputTokens: used,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    contextWindow: 200_000,
  },
})

type Spawn = { agentId: typeof AGENT_ID; intent: string; model?: AgentModel | undefined }

const FIRST: Spawn = { agentId: AGENT_ID, intent: 'read the tracing tree', model: OPUS }

const spawnedEvents = (args: {
  spawns: readonly Spawn[]
  from: readonly RecordEvent[]
}): readonly RecordEvent[] =>
  mintEvents({
    bodies: args.spawns.map((spawn) => ({
      type: 'agent-spawned' as const,
      agentId: spawn.agentId,
      agentType: 'general-purpose',
      intent: spawn.intent,
      mode: EAgentStart.Fresh,
      ...(spawn.model === undefined ? {} : { model: spawn.model }),
    })),
    from: headOf(args.from),
  })

export const endedEvents = (from: readonly RecordEvent[]): readonly RecordEvent[] =>
  mintEvents({
    bodies: [
      {
        type: 'agent-ended',
        agentId: AGENT_ID,
        agentType: 'general-purpose',
        intent: 'read the tracing tree',
        status: EAgentStatus.Finished,
        prose: 'read three files',
        turns: 2,
        toolCalls: 7,
      },
    ],
    from: headOf(from),
  })

export const modelSetEvents = (args: {
  from: readonly RecordEvent[]
  model: AgentModel
}): readonly RecordEvent[] =>
  mintEvents({
    bodies: [{ type: 'agent-model-set', agentId: AGENT_ID, model: args.model }],
    from: headOf(args.from),
  })

export const openChild = async (mounted: Mounted): Promise<string> => {
  mounted.setup.mockInput.pressKey('g', { ctrl: true })

  return frameWhen({
    setup: mounted.setup,
    holds: (frame) => frame.includes(ON_CHILD),
    within: WITHIN,
    describe: 'the child transcript',
  })
}

export const mountWithAgents = async (
  spawns: readonly Spawn[] = [FIRST],
): Promise<{ mounted: Mounted; events: readonly RecordEvent[] }> => {
  const mounted = await openSession()
  const measured = mintEvents({ bodies: [readingBody(100_000)] })
  const spawned = spawnedEvents({ spawns, from: measured })
  const events = [...measured, ...spawned]
  mounted.client()?.pushEvents({ sessionId: SESSION_ID, events, live: true })
  await frameShowing({
    setup: mounted.setup,
    text: spawns[0]?.intent ?? ON_CHILD,
    within: WITHIN,
  })
  await frameShowing({ setup: mounted.setup, text: MAIN_READING, within: WITHIN })
  return { mounted, events }
}

export const pushChildReading = (mounted: Mounted, used = 40_000): void => {
  mounted.client()?.pushEvents({
    sessionId: SESSION_ID,
    threadId: AGENT_ID,
    events: mintEvents({ bodies: [readingBody(used)] }),
    live: true,
  })
}

export const footerLineOf = (frame: string): string =>
  frame
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .at(-1) ?? ''

export const awaitFooter = (args: {
  mounted: Mounted
  holds: (footer: string) => boolean
  describe: string
}): Promise<string> =>
  frameWhen({
    setup: args.mounted.setup,
    holds: (frame) => args.holds(footerLineOf(frame)),
    within: WITHIN,
    describe: args.describe,
  })
