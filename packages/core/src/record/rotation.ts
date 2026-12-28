import type { CarriedMessage, TurnFold } from './checkpoint/folds/f05-turn'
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
  rotationCarriedIds?: ReadonlySet<EventId>
}

const sourceOf = (args: {
  events: readonly Event[]
  prompt: CarriedMessage
}): Event | undefined => {
  if (isSeqRef(args.prompt)) return undefined
  const prompt = args.prompt
  return (
    args.events.find((event) => event.type === prompt.type && event.seq === prompt.seq) ?? prompt
  )
}

const saidText = (event: EventOfType<'assistant-said'>): string =>
  event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')

const saysSomething = (event: Event): boolean =>
  event.type !== 'assistant-said' || saidText(event).trim() !== ''

const textOnly = (event: EventOfType<'assistant-said'>): EventOfType<'assistant-said'> => ({
  ...event,
  parts: [{ type: 'text', text: saidText(event) }],
})

const replyBefore = (args: {
  events: readonly Event[]
  seq: number
}): EventOfType<'assistant-said'> | undefined =>
  args.events.findLast(
    (event): event is EventOfType<'assistant-said'> =>
      event.type === 'assistant-said' && event.seq < args.seq && saidText(event).trim() !== '',
  )

function carriedOf(args: {
  events: readonly Event[]
  turn: TurnFold
  boundary: EventOfType<'rotated'> | undefined
}): readonly Event[] {
  const folded = args.turn.rotationPrompts
    .flatMap((prompt) => {
      const source = sourceOf({ events: args.events, prompt })
      return source === undefined ? [] : [source]
    })
    .filter(saysSomething)
  const first = folded.find((event) => event.type === 'user-said')
  if (first === undefined || args.boundary === undefined) return folded
  const carriedReply = folded.find(
    (event): event is EventOfType<'assistant-said'> =>
      event.type === 'assistant-said' && event.seq < first.seq,
  )
  const answered = carriedReply ?? replyBefore({ events: args.events, seq: first.seq })
  const rest =
    carriedReply === undefined ? folded : folded.filter((event) => event !== carriedReply)
  const last = replyBefore({ events: args.events, seq: args.boundary.seq })
  return [
    ...(answered === undefined ? [] : [textOnly(answered)]),
    ...rest,
    ...(last === undefined || last.id === answered?.id ? [] : [textOnly(last)]),
  ]
}

export function rotationProjection(args: {
  events: readonly Event[]
  turn: TurnFold
}): RotationProjection {
  const events = projectedEvents(args.events)
  const carried = carriedOf({
    events: args.events,
    turn: args.turn,
    boundary: latestRotationOf(args.events),
  })
  if (carried.length === 0) return { events }
  return {
    events: [...events, ...carried],
    rotationPromptIds: new Set(
      carried.filter((event) => event.type === 'user-said').map((event) => event.id),
    ),
    rotationCarriedIds: new Set(carried.map((event) => event.id)),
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
