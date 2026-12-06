import { EContextThreadKind, type RecordEvent, type RotationSettings } from '@dltech/atlas-core'

import type { HandoffContext } from '../../testing/handoff-suite'
import { recordedRequestsOf, type RecordedModelRequest } from '../../testing/model-requests'

export const ROTATE_NEEDLE = 'You write your own handoff brief'
export const ROTATED_NEEDLE = 'This thread was rotated'
export const WINDOW = 1_000
export const FORCED_AT_TOKENS = 600
export const PAST_THRESHOLD_USAGE = { inputTokens: 700, outputTokens: 10 }
export const FRESH_USAGE = { inputTokens: 40, outputTokens: 10 }

export const teammateRotationOf = (rotateAtTokens: number): RotationSettings => ({
  autoRotateAtPercent: 0,
  sessionKind: EContextThreadKind.Teammate,
  teammate: { nudgeAtTokens: 0, rotateAtTokens },
})

export const rowsOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

export const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

export const rotatedOf = async (
  ctx: HandoffContext,
): Promise<Extract<RecordEvent, { type: 'rotated' }>[]> => ofType(await rowsOf(ctx), 'rotated')

export const saidOf = (events: readonly RecordEvent[], text: string): number =>
  ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(text)).length

export const rotationRequestsOf = (args: {
  ctx: HandoffContext
  file: string
  host: string
}): RecordedModelRequest[] =>
  recordedRequestsOf(args.file).filter(
    (request) =>
      request.sessionId === args.ctx.sessionId &&
      request.host === args.host &&
      JSON.stringify(request.assembled).includes(ROTATE_NEEDLE),
  )
