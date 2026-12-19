import type { Event } from '@dltech/atlas-core'

import type { TurnEndingCall } from './turn-deps'

const lastPromptIndex = (events: readonly Event[]): number =>
  events.findLastIndex((event) => event.type === 'user-said' || event.type === 'nudge')

/** True when a call that ends the turn settled successfully since the thread's last prompt. */
export const endedByTool = (args: {
  events: readonly Event[]
  endsTurn: ((call: TurnEndingCall) => boolean) | undefined
}): boolean => {
  if (args.endsTurn === undefined) return false
  const from = lastPromptIndex(args.events)
  for (let index = args.events.length - 1; index > from; index -= 1) {
    const event = args.events[index]
    if (event === undefined || event.type !== 'tool-result' || event.error !== undefined) continue
    if (args.endsTurn({ name: event.name, callId: event.callId, ok: true })) return true
  }
  return false
}
