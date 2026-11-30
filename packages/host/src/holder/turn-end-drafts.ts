import {
  ERewindCause,
  ETurnEndedBy,
  ETurnOutcome,
  quickStopOf,
  type TurnNotify,
  type RecordEvent,
} from '@dltech/atlas-core'

import type { AppendBody } from './record/append-drafts'
import type { RecordCache } from './record/record-cache'
import type { TurnEnding } from './turn-boundary'

export const turnEndDraftsOf = (args: {
  events: readonly RecordEvent[]
  turnId: string
  ending: TurnEnding
  notify?: TurnNotify | undefined
}): AppendBody[] => {
  const ended: AppendBody = {
    type: 'turn-ended',
    turnId: args.turnId,
    outcome: args.ending.outcome,
    by: args.ending.by,
    ...(args.notify === undefined ? {} : { notify: args.notify }),
  }
  const stop = quickStopOf({ events: args.events, ending: args.ending })
  if (stop === null) return [ended]
  return [
    ended,
    {
      type: 'history-rewound',
      toSeq: stop.toSeq,
      draft: stop.draft,
      cause: ERewindCause.QuickStop,
    },
  ]
}

const readsHistory = (ending: TurnEnding): boolean =>
  ending.outcome === ETurnOutcome.Stopped && ending.by === ETurnEndedBy.Operator

export const turnEndDraftsFrom = async (args: {
  cache: Pick<RecordCache, 'ready' | 'windowEvents'>
  turnId: string
  ending: TurnEnding
  notify?: TurnNotify | undefined
}): Promise<AppendBody[]> => {
  const { cache, ...rest } = args
  if (!readsHistory(args.ending)) return turnEndDraftsOf({ ...rest, events: [] })
  await cache.ready()
  return turnEndDraftsOf({ ...rest, events: cache.windowEvents() })
}
