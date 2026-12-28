import { systemContext } from '../../context/envelope'
import { carriedContextIds } from '../../context/supersede'
import { latestRotationOf } from '../../record/rotation'
import { defineRule, type Rule } from '../rule'

const HANDOFF_PREFACE = 'This thread was rotated. This brief replaces the earlier history.'

const ACTIVE_REQUEST =
  'The operator messages carried over below belong to the turn that was in progress at rotation. Continue any unfinished work. Do not repeat completed actions.'

const HANDOFF_GUIDANCE =
  '$ATLAS_CONTEXT_DIR survives rotation. If you need more detail, check the relevant files there, such as plan.md, decisions.md or evidence/, when available.'

export function rotatedHandoff(): Rule {
  return defineRule({
    name: 'rotatedHandoff',
    apply: (input, ctx) => {
      const point = latestRotationOf(ctx.events)
      if (point === undefined) return input
      const current = carriedContextIds(ctx.events)
      const carried = input.messages.filter(
        (entry) => entry.origin.seq < point.seq && current.has(entry.origin.eventId),
      )
      const prompts = input.messages.filter(
        (entry) =>
          ctx.rotationCarriedIds?.has(entry.origin.eventId) === true ||
          ctx.rotationPromptIds?.has(entry.origin.eventId) === true,
      )
      const kept = input.messages.filter((entry) => entry.origin.seq >= point.seq)
      const content = [HANDOFF_PREFACE, point.handoff, HANDOFF_GUIDANCE]
      if (prompts.length > 0) content.push(ACTIVE_REQUEST)
      return {
        system: input.system,
        messages: [
          {
            message: {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: systemContext({
                    slot: 'rotation',
                    key: 'handoff',
                    content: content.join('\n\n'),
                  }),
                },
              ],
            },
            origin: { eventId: point.id, seq: point.seq },
          },
          ...prompts,
          ...carried,
          ...kept,
        ],
      }
    },
  })
}
