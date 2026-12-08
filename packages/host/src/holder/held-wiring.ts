import type { ThreadId } from '@dltech/atlas-core'

import { CrewRoom } from './crew'
import type { HeldActions } from './held-actions'
import { HeldObservation } from './held-observation'
import { wireHeldLoop } from './held-runner'
import type { HeldSessionDeps } from './held-session-deps'
import type { HeldTurns } from './held-turns'
import type { SessionRuntime } from './ports'
import type { LeaseLostError } from './record/lease-lost-error'
import type { SessionRecord } from './record/record-adapter'
import type { HeldRotation } from './rotation'

export const wireHeldRun = (args: {
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  epoch: number
  signal: AbortSignal
  turns: HeldTurns
  rotation: HeldRotation
  actions: HeldActions
  draining(): boolean
  contextReady?(): Promise<void>
  request(): void
  onLeaseLost(error: LeaseLostError): void
}): { crew: CrewRoom; observation: HeldObservation; wired: ReturnType<typeof wireHeldLoop> } => {
  const crew = new CrewRoom({
    deps: args.deps,
    runtime: args.runtime,
    parentRecord: args.record,
    parentThreadId: args.threadId,
    epoch: args.epoch,
    signal: args.signal,
    onLeaseLost: args.onLeaseLost,
  })
  const wired = wireHeldLoop({
    deps: args.deps,
    runtime: args.runtime,
    record: args.record,
    turns: args.turns,
    threadId: args.threadId,
    signal: args.signal,
    epoch: args.epoch,
    crew: crew.port(),
    crewRunning: () => crew.runningCount(),
    isDraining: args.draining,
    childrenRunning: () => crew.runningCount(),
    rotation: args.rotation,
  })
  const observation = new HeldObservation({
    deps: args.deps,
    runtime: args.runtime,
    record: args.record,
    threadId: args.threadId,
    branches: wired.branches,
    oom: wired.oom,
    podSamples: wired.podSamples,
    ...(args.contextReady === undefined ? {} : { contextReady: args.contextReady }),
    request: args.request,
  })
  observation.start()
  args.actions.attach({
    logStaged: wired.logStaged,
    runCommands: wired.runCommands,
    retryChild: (agentId) => crew.retry({ agentId }),
    settleWakeRetries: wired.settleWakeRetries,
    drainInput: wired.drainInput,
  })
  return { crew, observation, wired }
}
