import { z } from 'zod'

import type { RecordEvent } from './event'

export const sessionStartFailedSchema = z.object({
  type: z.literal('session-start-failed'),
  reason: z.string(),
  inboxHead: z.number().int().min(0),
  permanent: z.boolean(),
})

export type SessionStartFailed = z.infer<typeof sessionStartFailedSchema>

export const sessionStartRetriedSchema = z.object({
  type: z.literal('session-start-retried'),
  inboxId: z.number().int().min(0),
})

export type SessionStartRetried = z.infer<typeof sessionStartRetriedSchema>

export type StartFailure = {
  inboxHead: number
  reason: string
  permanent: boolean
  at: string
}

const ENDS_START_FAILURE: ReadonlySet<RecordEvent['type']> = new Set([
  'user-said',
  'assistant-said',
  'workspace-prepared',
  'workspace-prepare-failed',
  'run-failed',
  'session-start-retried',
  'workspace-attempt-started',
])

export const endsStartFailure = (event: RecordEvent): boolean => ENDS_START_FAILURE.has(event.type)

export const activeStartFailure = (events: readonly RecordEvent[]): StartFailure | undefined => {
  const index = events.findLastIndex((event) => event.type === 'session-start-failed')
  const failed = events[index]
  if (failed === undefined || failed.type !== 'session-start-failed') return undefined
  if (events.slice(index + 1).some((event) => ENDS_START_FAILURE.has(event.type))) return undefined
  return {
    inboxHead: failed.inboxHead,
    reason: failed.reason,
    permanent: failed.permanent,
    at: failed.at,
  }
}

export const startRetriedDraftsOf = (args: {
  events: readonly RecordEvent[]
  inboxId: number
}): readonly SessionStartRetried[] =>
  activeStartFailure(args.events) === undefined
    ? []
    : [{ type: 'session-start-retried', inboxId: args.inboxId }]
