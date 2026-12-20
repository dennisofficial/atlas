import { z } from 'zod'

import { noticeStampSchema } from './notice-stamp-schema'

export const runEventSchemas = [
  z.object({
    type: z.literal('run-event'),
    repo: z.string(),
    workflowRunId: z.number().int().positive(),
    workflow: z.string(),
    branch: z.string(),
    url: z.string(),
    status: z.string(),
    conclusion: z.string(),
    headSha: z.string().optional(),
    eventId: z.string().min(1).optional(),
    failedJobs: z.array(z.string()).optional(),
    subscriptionEnded: z.boolean().optional(),
    notice: noticeStampSchema.optional(),
  }),
] as const
