import type { InboxEntry } from '@dltech/atlas-core'

import { consumeStops } from './held-wait'
import type { HeldPrepare } from './held-prepare'
import type { HeldSessionDeps } from './held-session-deps'
import type { HeldTurns } from './held-turns'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'
import { settleOperatorOnStop } from './operator-stop'
import { closeOpenTurn } from './orphan-turn'
import { STOPPED_BY_OPERATOR } from './turn-boundary'

export const consumeStopOf = async (args: {
  deps: HeldSessionDeps
  turns: HeldTurns
  prepare: HeldPrepare
  runtime(): SessionRuntime | undefined
  record(): SessionRecord | undefined
  entries: readonly InboxEntry[]
  resumeAfterSeq: number
}): Promise<number> => {
  const record = args.record()
  await settleOperatorOnStop({ deps: args.deps, record, runtime: args.runtime() })
  if (!args.prepare.resumed) await args.prepare.failStopped()
  await consumeStops({ deps: args.deps, record, entries: args.entries })
  if (!args.turns.turnRunning)
    await closeOpenTurn({ deps: args.deps, record, ending: STOPPED_BY_OPERATOR })
  return record?.eventCache().currentHead().seq ?? args.resumeAfterSeq
}
