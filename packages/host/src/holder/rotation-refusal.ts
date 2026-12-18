import {
  ROTATION_REFUSED_NOTICE_STEPS,
  rotationRefusedText,
  type EReliefTrigger,
  type IdPort,
} from '@dltech/atlas-core'

import type { SessionRecord } from './record/record-adapter'
import type { ERotationReason } from './rotation-telemetry'

export type RotationAttempt = { rotated: true } | { rotated: false; reason?: string | undefined }

export const NOT_ROTATED: RotationAttempt = { rotated: false }

export type TracedRotationArgs = {
  reason: ERotationReason
  root: boolean
  used: number | null
  window: number | null
  instructions?: string | undefined
  auto?: { percent: number } | undefined
  signal?: AbortSignal | undefined
}

export async function appendRotationRefusal(args: {
  record: Pick<SessionRecord, 'threadId' | 'append'> | undefined
  ids: IdPort
  trigger: EReliefTrigger
  attempt: RotationAttempt
  inTurn: boolean
}): Promise<void> {
  const { record, attempt } = args
  if (record === undefined || !args.inTurn) return
  if (attempt.rotated || attempt.reason === undefined) return
  await record.append({
    threadId: record.threadId,
    runId: args.ids.nextRunId(),
    drafts: [
      {
        type: 'nudge',
        text: rotationRefusedText({ trigger: args.trigger, reason: attempt.reason }),
        lifetimeSteps: ROTATION_REFUSED_NOTICE_STEPS,
      },
    ],
  })
}
