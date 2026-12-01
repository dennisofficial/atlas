import type { RecordEventBody } from '../../event'
import { toCallId } from '../../../events/ids'
import { ERetryReason } from '../../../models/retry'
import { TOOL_SEARCH_NAME } from '../../../tools/deferred'
import { EWorkspaceStep, EWorkspaceStepState } from '../../workspace'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import type { Rng } from './rng'

export type Bodies = RecordEventBody[]

export type SimState = {
  inbox: number
  call: number
  turn: number
  shell: number
  agent: number
  sub: number
  resize: number
  attempt: number
  pendingInbox: number[]
  openCalls: string[]
  openShells: string[]
  openAgents: string[]
  openSubs: string[]
  openTurn: string | undefined
}

export const initialSim = (): SimState => ({
  inbox: 0,
  call: 0,
  turn: 0,
  shell: 0,
  agent: 0,
  sub: 0,
  resize: 0,
  attempt: 0,
  pendingInbox: [],
  openCalls: [],
  openShells: [],
  openAgents: [],
  openSubs: [],
  openTurn: undefined,
})

export const textOf = (rng: Rng, words: number): string =>
  Array.from({ length: words }, () => rng.pick(['alpha', 'beta', 'gamma', 'delta', 'omega'])).join(
    ' ',
  )

export const workspaceBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  sim.attempt += 1
  const attempt = sim.attempt
  const failed = rng.chance(0.3)
  return [
    { type: 'workspace-attempt-started', attempt },
    {
      type: 'workspace-step',
      step: EWorkspaceStep.Sandbox,
      state: EWorkspaceStepState.Done,
      attempt,
    },
    {
      type: 'workspace-step',
      step: EWorkspaceStep.Setup,
      state: EWorkspaceStepState.Started,
      command: 'bun install',
      attempt,
    },
    {
      type: 'sandbox-setup-reported',
      text: 'started',
      phase: 'started',
    } as unknown as RecordEventBody,
    failed
      ? { type: 'workspace-prepare-failed', reason: 'boom', inboxHead: sim.inbox, attempt }
      : {
          type: 'workspace-step',
          step: EWorkspaceStep.Setup,
          state: EWorkspaceStepState.Done,
          attempt,
        },
    ...(failed
      ? []
      : ([
          { type: 'workspace-prepared', ...(rng.chance(0.5) ? { instanceId: 'inst-1' } : {}) },
          ...wakeBodies({ sim, rng }),
        ] as Bodies)),
  ]
}

const wakeBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  const wakes = rng.pick([0, 1, 2, 3])
  return Array.from({ length: wakes }, (_, index) => [
    { type: 'sandbox-wake-started', wakeId: `wake-${index}`, provider: 'agent37' },
    {
      type: 'sandbox-wake-ended',
      wakeId: `wake-${index}`,
      outcome: rng.chance(0.8) ? 'failed' : 'ready',
      durationMs: 5,
      reason: 'slow',
      ...(rng.chance(0.8) ? { inboxHead: sim.inbox } : {}),
    },
  ]).flat() as Bodies
}

export const inputBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  sim.inbox += 1
  const inboxId = sim.inbox
  const text = rng.chance(0.05) ? textOf(rng, 3000) : textOf(rng, 6)
  sim.pendingInbox.push(inboxId)
  return [
    {
      type: 'input-posted',
      inboxId,
      kind: 'message',
      postedAt: '2026-11-02T12:00:00.000Z',
      message: { text },
    },
  ]
}

export const turnStartBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  sim.turn += 1
  sim.openTurn = `turn-${sim.turn}`
  const inboxId = sim.pendingInbox.shift()
  return [
    { type: 'turn-started', turnId: sim.openTurn, cause: ETurnCause.Input },
    ...(inboxId === undefined
      ? []
      : ([{ type: 'user-said', text: textOf(rng, 4), inboxId, via: undefined }] as Bodies)),
  ]
}

export const toolBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  sim.call += 1
  const callId = toCallId(`call-${sim.call}`)
  const bodies: Bodies = [
    { type: 'assistant-said', parts: [{ type: 'text', text: textOf(rng, 5) }] },
    {
      type: 'tool-called',
      callId,
      name: 'bash',
      input: { command: textOf(rng, rng.chance(0.05) ? 2500 : 3) },
      ordinal: 0,
    },
    { type: 'tool-dispatched', callId, name: 'bash', bootId: 'boot-1' },
    {
      type: 'fact-recorded',
      key: `${callId}.0`,
      kind: 'effect-started',
      value: { op: 'bash', digest: 'd' },
    },
  ]
  if (rng.chance(0.15)) {
    sim.openCalls.push(callId)
    return bodies
  }
  if (rng.chance(0.1)) bodies.push({ type: 'approval-requested', callId, reason: 'r' })
  bodies.push(
    rng.chance(0.1)
      ? { type: 'tool-denied', callId, name: 'bash', reason: 'no' }
      : { type: 'tool-result', callId, name: 'bash', output: textOf(rng, 4) },
  )
  return bodies
}

const DISCOVERABLE = [
  'mcp__docs__search',
  'mcp__docs__fetch',
  'mcp__mail__send',
  'mcp__notes__lookup',
] as const

export const searchBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  sim.call += 1
  const callId = toCallId(`call-${sim.call}`)
  const discovered = Array.from({ length: 1 + rng.int(3) }, () => rng.pick(DISCOVERABLE))
  return [
    { type: 'assistant-said', parts: [{ type: 'text', text: textOf(rng, 5) }] },
    {
      type: 'tool-called',
      callId,
      name: TOOL_SEARCH_NAME,
      input: { query: textOf(rng, 2) },
      ordinal: 0,
    },
    { type: 'tool-dispatched', callId, name: TOOL_SEARCH_NAME, bootId: 'boot-1' },
    {
      type: 'tool-result',
      callId,
      name: TOOL_SEARCH_NAME,
      output: textOf(rng, 4),
      modelText: 'found',
      discoveredTools: discovered,
    },
  ]
}

export const settleBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const callId = args.sim.openCalls.shift()
  if (callId === undefined) return []
  return [{ type: 'tool-result', callId: toCallId(callId), name: 'bash', output: 'late' }]
}

export const turnEndBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  const turnId = sim.openTurn
  if (turnId === undefined) return []
  sim.openTurn = undefined
  return [
    { type: 'assistant-said', parts: [{ type: 'text', text: textOf(rng, 8) }] },
    {
      type: 'turn-ended',
      turnId,
      outcome: rng.pick([ETurnOutcome.Completed, ETurnOutcome.Stopped, ETurnOutcome.Failed]),
      by: rng.pick([ETurnEndedBy.Agent, ETurnEndedBy.Operator]),
    },
  ]
}

export const factBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { rng, sim } = args
  const scope = `call-${1 + rng.int(Math.max(1, sim.call))}`
  const stop = rng.pick(['stop-owed', 'stop-paid'])
  return [
    { type: 'fact-recorded', key: `${stop}:${scope}`, kind: stop },
    {
      type: 'fact-recorded',
      key: `k${rng.int(6)}`,
      kind: rng.pick(['note', 'upload-placement']),
      value: rng.chance(0.1) ? { text: textOf(rng, 400) } : { n: rng.int(10) },
    },
    {
      type: 'retry-scheduled',
      key: `r${rng.int(3)}`,
      notBefore: '2026-11-02T12:05:00.000Z',
      attempt: 1,
      reason: ERetryReason.RateLimited,
    },
    {
      type: 'branches-observed',
      repo: `repo${rng.int(2)}`,
      head: 'main',
      branches: [],
      worktrees: [],
    },
  ]
}
