import type { ThreadId } from '@dltech/atlas-core'

import type { OpenChild } from './crew/open-children'
import { adoptChildrenOf, settleCrashedOf } from './held-runner'
import { relayOwedTeammateFailuresOf } from './teammate-failure-relay'
import { wireStopDebts } from './stop-debts'
import type { HeldSessionDeps } from './held-session-deps'
import { ETakeoverLap, type TakeOver } from './held-takeover'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export const settleAndAdoptOf = async (args: {
  takeOver: Pick<TakeOver, 'lapped'>
  crew: {
    adoptAll(children: readonly OpenChild[]): Promise<void>
    adoptAllSettled(children: readonly OpenChild[]): Promise<void>
  }
  deps: HeldSessionDeps
  runtime: SessionRuntime
  record: SessionRecord
  threadId: ThreadId
  epoch: number
  continueChildren: boolean
}): Promise<void> => {
  await settleCrashedOf(args)
  wireStopDebts({
    record: args.record,
    calls: args.runtime.remoteCalls,
    runId: () => args.deps.ids.nextRunId(),
    ...(args.deps.log === undefined ? {} : { log: args.deps.log }),
  })
  const children = await args.takeOver.lapped({
    lap: ETakeoverLap.Children,
    work: () => adoptChildrenOf(args),
  })
  await args.takeOver.lapped({
    lap: ETakeoverLap.Adopt,
    work: () =>
      args.continueChildren ? args.crew.adoptAll(children) : args.crew.adoptAllSettled(children),
  })
  relayOwedTeammateFailuresOf({ deps: args.deps, record: args.record })
}

export const runTurnPrelude = async (args: {
  takeOver: Pick<TakeOver, 'lapped'>
  settle: () => Promise<void>
  commands: () => Promise<void>
}): Promise<void> => {
  await args.takeOver.lapped({ lap: ETakeoverLap.Settle, work: args.settle })
  await args.takeOver.lapped({ lap: ETakeoverLap.Commands, work: args.commands })
}
