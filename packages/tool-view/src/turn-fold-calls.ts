import { ETurnPart, type FoldCall, type KeptCall, type TurnPart } from './turn-fold'

type PlacedCall = { part: number; call: number; value: FoldCall }

const placedCallsOf = (body: readonly TurnPart[]): PlacedCall[] =>
  body.flatMap((part, partIndex) =>
    part.kind === ETurnPart.Work
      ? part.calls.map((value, callIndex) => ({ part: partIndex, call: callIndex, value }))
      : [],
  )

const isAfter = (args: { later: PlacedCall; earlier: PlacedCall }): boolean =>
  args.later.part > args.earlier.part ||
  (args.later.part === args.earlier.part && args.later.call > args.earlier.call)

const recovers = (args: { later: PlacedCall; earlier: PlacedCall }): boolean =>
  isAfter(args) && args.later.value.name === args.earlier.value.name && !args.later.value.failed

export function keptCallsOf(body: readonly TurnPart[]): KeptCall[] {
  const placed = placedCallsOf(body)
  return placed
    .filter((entry) => entry.value.failed)
    .filter((entry) => !placed.some((later) => recovers({ later, earlier: entry })))
    .map((entry) => ({ part: entry.part, call: entry.call }))
}
