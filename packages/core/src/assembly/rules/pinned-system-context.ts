import { PINNED_SYSTEM_SLOTS, pinnedContextOf, type PinnedContextSlot } from '../../context/pinned'
import { defineRule, type Rule } from '../rule'

export function pinnedSystemContext({
  pins = PINNED_SYSTEM_SLOTS,
}: {
  pins?: readonly PinnedContextSlot[]
} = {}): Rule {
  return defineRule({
    name: 'pinnedSystemContext',
    apply: (input, ctx) => {
      const pinned = pinnedContextOf({ events: ctx.events, pins })
      if (pinned.length === 0) return input
      return {
        ...input,
        system: [
          ...input.system,
          ...pinned.map(({ event, pin }) => ({ text: event.content, source: pin.source })),
        ],
      }
    },
  })
}
