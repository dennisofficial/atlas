import { EAgentStart } from '../../../agents/start'
import { EAgentStatus } from '../../../agents/status'
import type { RecordEventBody } from '../../event'
import { toCallId, toThreadId } from '../../../events/ids'
import { toAccountId } from '../../../credentials/account'
import { EModelWaitCause, EWaitEpisodeKind } from '../../../model-recovery/waiting'
import { ERunFailureKind } from '../../../events/run-failure'
import { ESubscriptionActor, ESubscriptionEnd } from '../../../subscriptions/subscription'
import { EOomScope } from '../../../pod/pod-oom'
import { EModelFallbackReason } from '../../../events/agent-body'
import { EShellStatus } from '../../../shells/status'
import { EPodResizeNotice } from '../../../pod/pod-resize-notice'
import type { Rng } from './rng'

import type { Bodies, SimState } from './log-corpus-parts'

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
