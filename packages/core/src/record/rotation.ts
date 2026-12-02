import type { Event, EventOfType } from '../events/envelope'

export const NO_ROTATION = 0

export function latestRotationOf(events: readonly Event[]): EventOfType<'rotated'> | undefined {
  return events.findLast((event) => event.type === 'rotated')
}

export function rotationStartSeq(events: readonly Event[]): number {
  return latestRotationOf(events)?.seq ?? NO_ROTATION
}

export function projectedEvents(events: readonly Event[]): readonly Event[] {
  const from = rotationStartSeq(events)
  return from === NO_ROTATION ? events : events.filter((event) => event.seq >= from)
}

const RELIEF_MARKERS: ReadonlySet<string> = new Set(['rotated', 'history-summarised'])

export function reliefSince(args: { events: readonly Event[]; seq: number | undefined }): boolean {
  const from = args.seq ?? NO_ROTATION
  return args.events.some((event) => event.seq > from && RELIEF_MARKERS.has(event.type))
}
