import {
  closedByUnnamedOutcomeOf,
  COMMAND_OUTCOME_EVENT_TYPES,
  producesOutcome,
} from '../../command-entries'
import { EInputConsumed, ERewindCause } from '../../event'
import { commandInputName } from '../../input-events'
import type { StepInput } from '../types'

export type ConsumedCommand = { inboxId: number; seq: number; name: string | undefined }

export type CommandsFold = {
  names: ReadonlyMap<number, string>
  consumed: readonly ConsumedCommand[]
  unnamedOutcomeSeqs: ReadonlyMap<string, number>
}

export const initial: CommandsFold = {
  names: new Map(),
  consumed: [],
  unnamedOutcomeSeqs: new Map(),
}

const withName = (fold: CommandsFold, args: { inboxId: number; name: string }): CommandsFold => ({
  ...fold,
  names: new Map(fold.names).set(args.inboxId, args.name),
})

const finished = (fold: CommandsFold, inboxId: number): CommandsFold => ({
  ...fold,
  consumed: fold.consumed.filter((entry) => entry.inboxId !== inboxId),
})

const withoutName = (names: ReadonlyMap<number, string>, inboxId: number) => {
  if (!names.has(inboxId)) return names
  const next = new Map(names)
  next.delete(inboxId)
  return next
}

export const step = (fold: CommandsFold, input: StepInput): CommandsFold => {
  if (!input.visible) return fold
  const { event } = input
  if (event.type === 'input-posted') {
    const name = commandInputName(event.kind)
    return name === undefined ? fold : withName(fold, { inboxId: event.inboxId, name })
  }
  if (event.type === 'input-consumed') {
    const named =
      event.command === undefined
        ? fold
        : withName(fold, { inboxId: event.inboxId, name: event.command.name })
    if (event.consumed !== EInputConsumed.Command) return named
    return {
      ...named,
      names: withoutName(named.names, event.inboxId),
      consumed: [
        ...named.consumed,
        { inboxId: event.inboxId, seq: event.seq, name: named.names.get(event.inboxId) },
      ],
    }
  }
  if (event.type === 'input-refused') return finished(fold, event.inboxId)
  if (event.type === 'history-rewound' && event.cause === ERewindCause.QuickStop) return fold
  if (!COMMAND_OUTCOME_EVENT_TYPES.has(event.type)) return fold
  if ('inboxId' in event && event.inboxId !== undefined) return finished(fold, event.inboxId)
  const unnamedOutcomeSeqs = new Map(fold.unnamedOutcomeSeqs).set(event.type, event.seq)
  return {
    ...fold,
    unnamedOutcomeSeqs,
    consumed: fold.consumed.filter(
      (entry) =>
        !closedByUnnamedOutcomeOf({
          name: entry.name,
          seq: entry.seq,
          unnamedOutcomeSeqs,
        }),
    ),
  }
}

export const unfinishedCommandIdsOfFold = (fold: CommandsFold): readonly number[] =>
  fold.consumed
    .filter(
      (entry) =>
        producesOutcome(entry.name) &&
        !closedByUnnamedOutcomeOf({
          name: entry.name,
          seq: entry.seq,
          unnamedOutcomeSeqs: fold.unnamedOutcomeSeqs,
        }),
    )
    .map((entry) => entry.inboxId)
