import type { Event } from '@dltech/atlas-core'

import type { TurnEndingCall } from './turn-deps'

const lastPromptIndex = (events: readonly Event[]): number =>
  events.findLastIndex((event) => event.type === 'user-said' || event.type === 'nudge')

/** True when a settled call says the turn ends, with whether the call itself succeeded. */
export const endedByTool = (args: {
  events: readonly Event[]
  endsTurn: ((call: TurnEndingCall) => boolean) | undefined
}): boolean => {
  if (args.endsTurn === undefined) return false
  const from = lastPromptIndex(args.events)
  for (let index = args.events.length - 1; index > from; index -= 1) {
    const event = args.events[index]
    if (event === undefined || event.type !== 'tool-result') continue
    if (args.endsTurn({ name: event.name, callId: event.callId, ok: event.error === undefined }))
      return true
  }
  return false
}
