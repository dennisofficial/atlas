import { ESandboxStatus } from '@dltech/atlas-protocol'
import { agent37StartFailureOf } from '@dltech/atlas-pods/sandbox/agent37/agent37-provider-failure'
import { z } from 'zod'

export const AGENT37_STATUS_EVENT = 'instance.status.updated'

// https://www.agent37.com/docs/agents-api/instances/object.md — the delivery carries the most recent
// lifecycle failure, which lingers after Agent37 has moved on, so the start rule decides whether it
// names this status change.
const statusReasonSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
  detail: z.string().optional(),
  operation: z.string().optional(),
  at: z.number().optional(),
})

const statusEventSchema = z.object({
  type: z.string(),
  timestamp: z.string().min(1),
  data: z.object({
    id: z.string().min(1),
    status: z.nativeEnum(ESandboxStatus),
    status_reason: statusReasonSchema.nullish(),
  }),
})

export type Agent37StatusEvent = {
  instanceId: string
  status: ESandboxStatus
  reason?: string | undefined
  at: string
}

const failureMessageOf = (args: {
  status: ESandboxStatus
  reason: z.infer<typeof statusReasonSchema> | null | undefined
  at: string
}): string | undefined => {
  const failure = agent37StartFailureOf({
    status: args.status,
    reason:
      args.reason === null || args.reason === undefined
        ? null
        : { ...args.reason, code: args.reason.code ?? 'unknown' },
    enteredStatusAtMs: Date.parse(args.at),
  })
  return failure?.message
}

export const agent37StatusEventOf = (payload: unknown): Agent37StatusEvent | null => {
  const parsed = statusEventSchema.safeParse(payload)
  if (!parsed.success) return null
  if (parsed.data.type !== AGENT37_STATUS_EVENT) return null
  if (Number.isNaN(Date.parse(parsed.data.timestamp))) return null
  const at = new Date(parsed.data.timestamp).toISOString()
  const reason = failureMessageOf({
    status: parsed.data.data.status,
    reason: parsed.data.data.status_reason,
    at,
  })
  return {
    instanceId: parsed.data.data.id,
    status: parsed.data.data.status,
    ...(reason === undefined || reason.length === 0 ? {} : { reason }),
    at,
  }
}
