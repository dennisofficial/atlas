import { type BacklogRefusal, type EBacklogRefusal } from './change'
import { occupiesArea } from './claim'
import { type BacklogActor, type BacklogEntry, EBacklogActor } from './entry'
import { type BacklogItem, EBacklogState } from './item'
import type { BacklogStep } from './step-result'

type PlainRefusal = Exclude<
  BacklogRefusal['kind'],
  EBacklogRefusal.Overlap | EBacklogRefusal.OverLimit
>

export const refused = (kind: PlainRefusal): BacklogStep => ({ ok: false, refusal: { kind } })

export const unchanged = (item: BacklogItem): BacklogStep => ({ ok: true, item, entries: [] })

const keepsArea = (item: BacklogItem): boolean =>
  occupiesArea(item) || item.state === EBacklogState.NeedsDecision

export const changed = (args: {
  item: BacklogItem
  at: string
  entries: readonly BacklogEntry[]
}): BacklogStep => ({
  ok: true,
  item: {
    ...args.item,
    area: keepsArea(args.item) ? args.item.area : [],
    updatedAt: args.at,
  },
  entries: args.entries,
})

export const isHeldByAnother = (args: { item: BacklogItem; by: BacklogActor }): boolean =>
  args.by.kind === EBacklogActor.Session &&
  args.item.sessionId !== null &&
  args.item.sessionId !== args.by.sessionId

export const withoutHolder = (item: BacklogItem): BacklogItem => ({
  ...item,
  state: item.state === EBacklogState.InProgress ? EBacklogState.Found : item.state,
  sessionId: null,
  claimedAt: null,
})
