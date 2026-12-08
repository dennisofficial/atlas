import { z } from 'zod'

export const POD_REPLACE_TASK_ID = 'pod-replace'

export const podReplacePayloadSchema = z.object({
  podSessionId: z.string().min(1),
  instanceId: z.string().min(1),
})

export type PodReplacePayload = z.infer<typeof podReplacePayloadSchema>

export enum EPodReplaceOutcome {
  Replaced = 'replaced',
  AlreadyUnlinked = 'already-unlinked',
}

export type PodReplaceOutput = { outcome: EPodReplaceOutcome }

export const podReplaceIdempotencyKey = (payload: PodReplacePayload): string =>
  `pod-replace:${payload.podSessionId}:${payload.instanceId}`
