import { toEventId, type Event, type EventId } from '@dltech/atlas-core'

type SummaryEvent = Event & { type: 'history-compacted' }

export type PlacedSummaries = {
  events: Event[]
  moved: ReadonlySet<EventId>
}

const BETWEEN_TWO_SEQS = 0.5

export const boundaryIdOf = (summaryId: string): EventId => toEventId(`${summaryId}:cut`)

const cutIndexOf = (args: { event: SummaryEvent; others: readonly Event[] }): number => {
  const found = args.others.findIndex((other) => other.seq > args.event.throughSeq)
  return found === -1 ? args.others.length : found
}

const boundaryOf = (args: { event: SummaryEvent; neighbour: Event | undefined }): SummaryEvent => ({
  ...args.event,
  id: boundaryIdOf(args.event.id),
  seq: args.event.throughSeq + BETWEEN_TWO_SEQS,
  at: args.neighbour?.at ?? args.event.at,
})

export function withSummaryBoundaries(events: readonly Event[]): PlacedSummaries {
  const placed = new Map<number, SummaryEvent[]>()
  const moved = new Set<EventId>()
  const others: Event[] = []

  const place = (args: { index: number; event: SummaryEvent }): void => {
    placed.set(args.index, [...(placed.get(args.index) ?? []), args.event])
  }

  for (const event of events) {
    if (event.type !== 'history-compacted') {
      others.push(event)
      continue
    }
    const cut = cutIndexOf({ event, others })
    if (cut < others.length) {
      moved.add(event.id)
      place({
        index: cut,
        event: boundaryOf({ event, neighbour: others[cut - 1] ?? others[cut] }),
      })
    }
    place({ index: others.length, event })
  }

  const ordered = others.flatMap((event, index): Event[] => [...(placed.get(index) ?? []), event])
  return { events: [...ordered, ...(placed.get(others.length) ?? [])], moved }
}
