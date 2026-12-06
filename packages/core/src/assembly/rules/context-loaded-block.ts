import { contextBlock } from '../../context/render'
import { EContextRendering } from '../../context/supersede'
import type { EventOfType } from '../../events/envelope'

export const REPLACES_EARLIER_LINE = 'This replaces the earlier version of this block.'

export const EARLIER_NO_LONGER_APPLIES_LINE = 'The earlier version of this block no longer applies.'

const renderedContent = (args: { content: string; rendering: EContextRendering }): string => {
  if (args.rendering === EContextRendering.Retirement) return EARLIER_NO_LONGER_APPLIES_LINE
  if (args.rendering === EContextRendering.Replacement) {
    return `${REPLACES_EARLIER_LINE}\n\n${args.content}`
  }
  return args.content
}

export function contextLoadedBlock({
  event,
  rendering,
}: {
  event: EventOfType<'context-loaded'>
  rendering: EContextRendering
}): string {
  return contextBlock({
    slot: event.slot,
    key: event.key,
    content: renderedContent({ content: event.content, rendering }),
  })
}
