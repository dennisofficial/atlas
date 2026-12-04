import type { ThreadId } from '../../../events/ids'
import type { RunFailureAgent } from '../../../events/run-failure'
import {
  repairOfStops,
  stopOfEnding,
  stopOfFailure,
  waitStopsFrom,
  type CredentialRepair,
  type OpenStop,
} from '../../../repair/repair-episode'
import type { RecordEvent } from '../../event'
import { isCached, type StepInput } from '../types'
import * as waits from './f14-waits'

export type RepairFold = {
  openMain: readonly OpenStop[]
  openChild: ReadonlyMap<string, OpenStop>
  spawned: ReadonlyMap<string, RunFailureAgent>
  waits: waits.WaitsFold
  failedMain: boolean
}

export const initial: RepairFold = {
  openMain: [],
  openChild: new Map(),
  spawned: new Map(),
  waits: waits.initial,
  failedMain: false,
}

const withoutChild = (fold: RepairFold, agentId: string): ReadonlyMap<string, OpenStop> => {
  if (!fold.openChild.has(agentId)) return fold.openChild
  const next = new Map(fold.openChild)
  next.delete(agentId)
  return next
}

const stepFailures = (args: { fold: RepairFold; event: RecordEvent; main: string }): RepairFold => {
  const { fold, event } = args
  switch (event.type) {
    case 'run-failed': {
      if (event.threadId !== args.main) return fold
      const stop = stopOfFailure(event)
      const failed = { ...fold, failedMain: true }
      if (stop === null) return failed
      return {
        ...failed,
        openMain: [...fold.openMain.filter((kept) => kept.seq !== stop.seq), stop],
      }
    }
    case 'run-failure-dismissed': {
      const openChild = new Map(fold.openChild)
      for (const [agentId, stop] of fold.openChild) {
        if (stop.seq === event.failureSeq) openChild.delete(agentId)
      }
      return {
        ...fold,
        openMain: fold.openMain.filter((stop) => stop.seq !== event.failureSeq),
        openChild,
      }
    }
    case 'turn-started':
      return event.threadId === args.main ? { ...fold, openMain: [], failedMain: false } : fold
    case 'user-said':
      return {
        ...fold,
        openChild: new Map(),
        openMain: event.threadId === args.main ? [] : fold.openMain,
        ...(event.threadId === args.main ? { failedMain: false } : {}),
      }
    case 'agent-ended': {
      const stop = stopOfEnding(event)
      const cleared = withoutChild(fold, event.agentId)
      return {
        ...fold,
        openChild: stop === null ? cleared : new Map(cleared).set(event.agentId, stop),
      }
    }
    case 'agent-restarted':
      return { ...fold, openChild: withoutChild(fold, event.agentId) }
    case 'agent-spawned':
      return {
        ...fold,
        spawned: new Map(fold.spawned).set(event.agentId, {
          agentId: event.agentId,
          agentType: event.agentType,
          intent: event.intent,
        }),
      }
    default:
      return fold
  }
}

export const step = (args: { fold: RepairFold; input: StepInput; main: string }): RepairFold => {
  if (!isCached(args.input)) return args.fold
  const { event } = args.input
  const stepped = stepFailures({ fold: args.fold, event, main: args.main })
  const stepWaits = waits.stepWaits(stepped.waits, event)
  return stepWaits === stepped.waits ? stepped : { ...stepped, waits: stepWaits }
}

export const credentialRepairOfFold = (args: {
  fold: RepairFold
  mainThreadId: ThreadId
}): CredentialRepair | null =>
  repairOfStops([
    ...args.fold.openMain,
    ...args.fold.openChild.values(),
    ...waitStopsFrom({
      mainThreadId: args.mainThreadId,
      spawned: args.fold.spawned,
      latest: args.fold.waits.latest,
      waiting: waits.waitingOfFold(args.fold.waits),
    }),
  ])

export const repairHoldsResumeOfFold = (args: {
  fold: RepairFold
  mainThreadId: ThreadId
}): boolean => credentialRepairOfFold(args)?.main === true

export const failedRunHoldsResumeOfFold = (fold: RepairFold): boolean => fold.failedMain
