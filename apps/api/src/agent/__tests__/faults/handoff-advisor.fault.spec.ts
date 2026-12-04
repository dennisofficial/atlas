import { writeFileSync } from 'node:fs'

import type { AssistantPart } from '@dltech/atlas-core'
import { expect } from 'bun:test'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'

import type { HostProcess, ReadEvent } from '../../testing/fault-rig'
import {
  describeHandoff,
  waitUntil,
  POD_EFFECT_WAIT_MS,
  type HandoffContext,
  type HandoffScenario,
} from '../../testing/handoff-suite'
import { callIdOf } from './fault-support'

process.env.ATLAS_API_ORIGIN ??= 'http://127.0.0.1:3400'

const CALL_ID = 'c1'
const ADVISOR_NEEDLE = 'You are the advisor.'
const ADVISOR_ANSWER = 'the migration is missing its down path'
const KNOBS = { drainCapMs: 1_000 }

type ResultEvent = { modelText?: string; error?: { message: string } }

const nameOf = (row: ReadEvent): string | undefined => (row.event as { name?: string }).name

const advisorCallsOf = async (ctx: HandoffContext): Promise<ReadEvent[]> =>
  (await ctx.events()).filter((row) => row.type === 'tool-dispatched' && nameOf(row) === 'advisor')

const advisorResultsOf = async (ctx: HandoffContext): Promise<ReadEvent[]> =>
  (await ctx.events()).filter((row) => row.type === 'tool-result' && nameOf(row) === 'advisor')

const textOf = (parts: readonly AssistantPart[]): string =>
  parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('')

const saidOf = async (ctx: HandoffContext): Promise<string[]> =>
  (await ctx.events())
    .filter((row) => row.type === 'assistant-said')
    .map((row) => textOf((row.event as { parts?: readonly AssistantPart[] }).parts ?? []))

const advisorRouteOf = (ctx: HandoffContext): ScriptedModelStep[] => [
  { text: ADVISOR_ANSWER, gateFile: ctx.path('gate') },
]

const scriptsOf = (ctx: HandoffContext): Record<string, ScriptedModelStep[]> => ({
  [ctx.sessionId]: [
    {
      calls: [{ callId: CALL_ID, name: 'advisor', input: { question: 'is this approach right?' } }],
    },
    { text: 'host a finished' },
  ],
  [`${ctx.sessionId}#${ADVISOR_NEEDLE}`]: advisorRouteOf(ctx),
})

const takeOverScriptsOf = (ctx: HandoffContext): Record<string, ScriptedModelStep[]> => ({
  [ctx.sessionId]: [{ text: 'host b finished' }],
  [`${ctx.sessionId}#${ADVISOR_NEEDLE}`]: advisorRouteOf(ctx),
})

const startAdvisorCall = async (ctx: HandoffContext): Promise<HostProcess> => {
  const hostA = await ctx.rig.spawnHost({
    label: 'host-a',
    daemonUrl: ctx.daemon.url,
    workspace: ctx.workspace,
    knobs: KNOBS,
    scripts: scriptsOf(ctx),
  })
  await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
  try {
    await waitUntil({
      what: 'the advisor call to be dispatched',
      check: async () => (await advisorCallsOf(ctx)).length === 1,
    })
    return hostA
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${message}\nhostA logs:\n${hostA.logs().join('\n')}`)
  }
}

const scenario: HandoffScenario = {
  name: 'an advisor call that outlives the turn',
  prompt: 'ask the advisor',
  knobs: KNOBS,
  podRestart: 'survives',
  start: startAdvisorCall,
  takeOverScripts: ({ ctx }) => takeOverScriptsOf(ctx),

  async inFlight(ctx) {
    expect((await advisorCallsOf(ctx)).length).toBeGreaterThanOrEqual(1)
  },

  async release(ctx) {
    writeFileSync(ctx.path('gate'), 'go\n')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the advisor call to report one result',
      check: async () => (await advisorResultsOf(ctx)).length >= 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    const calls = await advisorCallsOf(ctx)
    const results = await advisorResultsOf(ctx)
    const callIds = new Set(calls.map(callIdOf))
    expect(callIds.size).toBe(1)
    for (const callId of callIds) {
      expect(results.filter((row) => callIdOf(row) === callId)).toHaveLength(1)
    }
    expect(results).toHaveLength(1)
    const [only] = results
    if (only === undefined) throw new Error('the advisor call reported no result')
    const event = only.event as ResultEvent
    const text = event.modelText ?? event.error?.message ?? ''
    expect(text).toContain(ADVISOR_ANSWER)
    await waitUntil({
      what: 'the turn to finish after the advisor result',
      check: async () => (await saidOf(ctx)).some((said) => said.includes('finished')),
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
  },

  async runs(ctx) {
    return (await advisorResultsOf(ctx)).length
  },
}

describeHandoff(scenario)
