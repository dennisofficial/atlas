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

const sourceOf = (args: { events: readonly Event[]; prompt: EventOfType<'user-said'> }): Event =>
  args.events.find(
    (event): event is EventOfType<'user-said'> =>
      event.type === 'user-said' && event.seq === args.prompt.seq,
  ) ?? args.prompt

const saidText = (event: EventOfType<'assistant-said'>): string =>
  event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')

const answeredReplyOf = (args: {
  events: readonly Event[]
  prompt: EventOfType<'user-said'>
  boundary: number
}): EventOfType<'assistant-said'> | undefined =>
  args.events.findLast(
    (event): event is EventOfType<'assistant-said'> =>
      event.type === 'assistant-said' &&
      event.seq > args.prompt.seq &&
      event.seq < args.boundary &&
      saidText(event).trim() !== '',
  )

function carriedPromptsOf(args: {
  events: readonly Event[]
  turn: TurnFold
  boundary: EventOfType<'rotated'> | undefined
}): readonly Event[] {
  const said = args.turn.rotationPrompts.flatMap((prompt) =>
    isSeqRef(prompt) ? [] : [sourceOf({ events: args.events, prompt })],
  )
  const last = said.at(-1)
  if (last === undefined || last.type !== 'user-said' || args.boundary === undefined) return said
  const reply = answeredReplyOf({ events: args.events, prompt: last, boundary: args.boundary.seq })
  return reply === undefined ? said : [...said, reply]
}

export function rotationProjection(args: {
  events: readonly Event[]
  turn: TurnFold
}): RotationProjection {
  const events = projectedEvents(args.events)
  const prompts = carriedPromptsOf({
    events: args.events,
    turn: args.turn,
    boundary: latestRotationOf(args.events),
  })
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
