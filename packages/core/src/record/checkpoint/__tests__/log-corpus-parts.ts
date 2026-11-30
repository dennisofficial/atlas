import { EAgentStart } from '../../../agents/start'
import { EAgentStatus } from '../../../agents/status'
import type { RecordEventBody } from '../../event'
import { toCallId, toThreadId } from '../../../events/ids'
import { toAccountId } from '../../../credentials/account'
import { ERetryReason } from '../../../models/retry'
import { EWorkspaceStep, EWorkspaceStepState } from '../../workspace'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import { EModelWaitCause, EWaitEpisodeKind } from '../../../model-recovery/waiting'
import { ERunFailureKind } from '../../../events/run-failure'
import { ESubscriptionActor, ESubscriptionEnd } from '../../../subscriptions/subscription'
import { EOomScope } from '../../../pod/pod-oom'
import { EModelFallbackReason } from '../../../events/agent-body'
import { EShellStatus } from '../../../shells/status'
import { EPodResizeNotice } from '../../../pod/pod-resize-notice'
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
    ...(failed ? [] : ([{ type: 'workspace-prepared' }] as Bodies)),
  ]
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

export const crewBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  const done = sim.openAgents.shift()
  if (done !== undefined && rng.chance(0.6)) {
    return [
      {
        type: 'agent-ended',
        agentId: toThreadId(done),
        agentType: 'worker',
        intent: 'i',
        status: rng.pick([EAgentStatus.Finished, EAgentStatus.Failed]),
        prose: 'p',
        turns: 1,
        toolCalls: 1,
      },
    ]
  }
  if (done !== undefined) sim.openAgents.push(done)
  sim.agent += 1
  sim.call += 1
  const agentId = `agent-${sim.agent}`
  sim.openAgents.push(agentId)
  return [
    {
      type: 'tool-called',
      callId: toCallId(`call-${sim.call}`),
      name: 'spawn',
      input: {},
      ordinal: 0,
    },
    {
      type: 'agent-spawned',
      agentId: toThreadId(agentId),
      agentType: 'worker',
      intent: 'do',
      mode: EAgentStart.Fresh,
      callId: toCallId(`call-${sim.call}`),
    },
    { type: 'tool-result', callId: toCallId(`call-${sim.call}`), name: 'spawn', output: 'ok' },
  ]
}

export const lifecycleBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  const bodies: Bodies = []
  const shell = sim.openShells.shift()
  if (shell !== undefined && rng.chance(0.5)) {
    bodies.push({
      type: 'background-shell-ended',
      shellId: shell,
      command: 'sleep',
      bootId: 'boot-1',
      status: EShellStatus.Exited,
      output: '',
      droppedCharacters: 0,
      remainingCharacters: 0,
    })
  } else {
    if (shell !== undefined) sim.openShells.push(shell)
    sim.shell += 1
    sim.openShells.push(`sh-${sim.shell}`)
    bodies.push({
      type: 'background-shell-started',
      shellId: `sh-${sim.shell}`,
      command: 'sleep',
      bootId: 'boot-1',
    })
  }
  const sub = sim.openSubs.shift()
  if (sub !== undefined && rng.chance(0.5)) {
    bodies.push({
      type: 'subscription-ended',
      subscriptionId: sub,
      reason: ESubscriptionEnd.Completed,
      by: ESubscriptionActor.Agent,
    })
  } else {
    if (sub !== undefined) sim.openSubs.push(sub)
    sim.sub += 1
    sim.openSubs.push(`sub-${sim.sub}`)
    bodies.push({
      type: 'subscription-created',
      subscriptionId: `sub-${sim.sub}`,
      provider: 'github.pull-request',
      target: {},
      label: 'l',
      createdBy: ESubscriptionActor.Agent,
    })
  }
  return bodies
}

export const resizeBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { sim, rng } = args
  sim.resize += 1
  const generation = sim.resize
  const started: RecordEventBody = { type: 'pod-resize-started', vcpus: 2, memoryGb: 4, generation }
  if (rng.chance(0.4)) return [started]
  return [
    started,
    { type: 'pod-resized', vcpus: 2, memoryGb: 4, generation, outcome: EPodResizeNotice.Applied },
  ]
}

export const failureBodies = (args: { sim: SimState; rng: Rng }): Bodies => {
  const { rng } = args
  if (rng.chance(0.2)) {
    return [
      { type: 'worktree-entered', path: '/w', branch: 'b' },
      {
        type: 'pod-ran-out-of-memory',
        incidentId: `inc-${rng.int(5)}`,
        scope: EOomScope.Pod,
        processes: 1,
        memory: { commandLimitBytes: 1, podBytes: 2 },
      },
      {
        type: 'model-fell-back',
        role: 'r',
        agentId: toThreadId(`agent-${rng.int(3)}`),
        from: { ref: 'a', label: 'a' },
        to: { ref: 'b', label: 'b' },
        reason: EModelFallbackReason.CredentialFailed,
      },
    ]
  }
  const accountId = toAccountId(`acct-${rng.int(2)}`)
  const waiting = rng.chance(0.5)
  if (!waiting) {
    return [
      {
        type: 'run-failed',
        failure: {
          kind: rng.pick([ERunFailureKind.Auth, ERunFailureKind.Quota, ERunFailureKind.Other]),
          message: 'm',
          providerId: 'p',
          accountId,
        },
      },
    ]
  }
  const episode = {
    kind: EWaitEpisodeKind.Credential as const,
    key: { accountId, providerId: 'p', modelId: 'm' },
    generation: rng.int(3),
  }
  return [
    rng.chance(0.5)
      ? {
          type: 'model-waiting',
          waiting: {
            episode,
            cause: EModelWaitCause.Availability,
            providerId: 'p',
            accountId,
            modelId: 'm',
            reason: null,
            resetAt: null,
            affectedThreadIds: [toThreadId('thread-1')],
          },
        }
      : { type: 'model-wait-cleared', episode, cause: EModelWaitCause.Availability },
  ]
}
