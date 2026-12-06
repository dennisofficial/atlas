import { z } from 'zod'

import type { Event } from '../events/envelope'
import type { CallId } from '../events/ids'
import { eventsOfType, inputForCall } from '../events/projections'
import { latestReliefSeq } from '../record/rotation'

export const ROTATE_CONTEXT_TOOL_NAME = 'rotate_context'

const ROTATE_INSTRUCTIONS_LIMIT = 2000

export const rotateContextInputSchema = z.strictObject({
  instructions: z.string().max(ROTATE_INSTRUCTIONS_LIMIT).optional(),
})

export type RotateRequest = { callId: CallId; instructions?: string | undefined }

const instructionsOf = (input: unknown): string | undefined => {
  const parsed = rotateContextInputSchema.safeParse(input)
  if (!parsed.success) return undefined
  const trimmed = parsed.data.instructions?.trim()
  return trimmed === undefined || trimmed === '' ? undefined : trimmed
}

export function rotateRequestOf(events: readonly Event[]): RotateRequest | undefined {
  const after = latestReliefSeq(events) ?? 0
  const succeeded = new Set(
    eventsOfType({ events, type: 'tool-result' })
      .filter((event) => event.error === undefined)
      .map((event) => event.callId),
  )
  const call = eventsOfType({ events, type: 'tool-called' }).findLast(
    (event) =>
      event.name === ROTATE_CONTEXT_TOOL_NAME && event.seq > after && succeeded.has(event.callId),
  )
  if (call === undefined) return undefined
  const instructions = instructionsOf(inputForCall({ events, callId: call.callId }))
  return instructions === undefined
    ? { callId: call.callId }
    : { callId: call.callId, instructions }
}
