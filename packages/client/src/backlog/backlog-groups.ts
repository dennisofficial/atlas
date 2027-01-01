import { EBacklogState, isClosedBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

export enum EBacklogGroup {
  Decisions = 'decisions',
  Open = 'open',
  Closed = 'closed',
}

export type BacklogGroup = { group: EBacklogGroup; items: readonly BacklogItemSummary[] }

export const ALL_ROUTINES = 'all'
export const NO_ROUTINE = 'none'

export const backlogGroupOf = (item: Pick<BacklogItemSummary, 'state'>): EBacklogGroup => {
  if (item.state === EBacklogState.NeedsDecision) return EBacklogGroup.Decisions
  return isClosedBacklogState(item.state) ? EBacklogGroup.Closed : EBacklogGroup.Open
}

const askedAtOf = (item: BacklogItemSummary): string => item.decision?.askedAt ?? ''

export const backlogGroupsOf = (items: readonly BacklogItemSummary[]): readonly BacklogGroup[] => {
  const inGroup = (group: EBacklogGroup) => items.filter((item) => backlogGroupOf(item) === group)
  return [
    {
      group: EBacklogGroup.Decisions,
      items: [...inGroup(EBacklogGroup.Decisions)].sort((left, right) =>
        askedAtOf(left).localeCompare(askedAtOf(right)),
      ),
    },
    { group: EBacklogGroup.Open, items: inGroup(EBacklogGroup.Open) },
    { group: EBacklogGroup.Closed, items: inGroup(EBacklogGroup.Closed) },
  ].filter(({ items: held }) => held.length > 0)
}

export const routineFilterOf = (choice: string): string | null | undefined => {
  if (choice === ALL_ROUTINES) return undefined
  return choice === NO_ROUTINE ? null : choice
}

export const ofRoutine = (args: {
  items: readonly BacklogItemSummary[]
  routineId: string | null | undefined
}): readonly BacklogItemSummary[] =>
  args.routineId === undefined
    ? args.items
    : args.items.filter((item) => item.routineId === args.routineId)
