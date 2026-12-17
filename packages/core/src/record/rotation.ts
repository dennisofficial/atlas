import type { TurnFold } from './checkpoint/folds/f05-turn'
import { isSeqRef } from './checkpoint/types'
import type { Event, EventOfType } from '../events/envelope'
import type { EventId } from '../events/ids'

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

export type RotationProjection = {
  events: readonly Event[]
  rotationPromptIds?: ReadonlySet<EventId>
}

export function rotationProjection(args: {
  events: readonly Event[]
  turn: TurnFold
}): RotationProjection {
  const events = projectedEvents(args.events)
  const prompts = args.turn.rotationPrompts.filter(
    (prompt): prompt is EventOfType<'user-said'> => !isSeqRef(prompt),
  )
  if (prompts.length === 0) return { events }
  return {
    events: [...prompts, ...events],
    rotationPromptIds: new Set(prompts.map((prompt) => prompt.id)),
  }
}

export function pendingRotationOf(
  events: readonly Event[],
): EventOfType<'rotation-pending'> | undefined {
  const pending = events.findLast((event) => event.type === 'rotation-pending')
  return pending === undefined || pending.seq < rotationStartSeq(events) ? undefined : pending
}

const RELIEF_MARKERS: ReadonlySet<string> = new Set(['rotated', 'history-compacted'])

export function latestReliefSeq(events: readonly Event[]): number | undefined {
  return events.findLast((event) => RELIEF_MARKERS.has(event.type))?.seq
}

export function reliefSince(args: { events: readonly Event[]; seq: number | undefined }): boolean {
  const latest = latestReliefSeq(args.events)
  return latest !== undefined && latest > (args.seq ?? NO_ROTATION)
}
