import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import { z } from 'zod'

export const sessionMcpTaskLinkSchema = z.strictObject({
  key: z.string(),
  url: z.string().min(1),
  host: z.string().min(1),
  message: z.string(),
  opened: z.boolean(),
})

export type SessionMcpTaskLink = z.infer<typeof sessionMcpTaskLinkSchema>

export const sessionMcpTaskSchema = z.strictObject({
  id: z.string().min(1),
  threadId: z.string().min(1),
  toolCallId: z.string().min(1),
  server: z.string().min(1),
  tool: z.string().min(1),
  status: z.enum(EMcpTaskStatus),
  statusMessage: z.string().optional(),
  startedAt: z.string().min(1),
  link: sessionMcpTaskLinkSchema.optional(),
  links: z.array(sessionMcpTaskLinkSchema).optional(),
})

export type SessionMcpTask = z.infer<typeof sessionMcpTaskSchema>

export const sessionStopMcpTaskInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  taskId: z.string().min(1),
})

export const sessionStopMcpTaskOutputSchema = z.strictObject({ stopped: z.boolean() })

export type SessionStopMcpTaskInput = z.infer<typeof sessionStopMcpTaskInputSchema>
export type SessionStopMcpTaskOutput = z.infer<typeof sessionStopMcpTaskOutputSchema>

export const sessionAnswerMcpTaskInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  taskId: z.string().min(1),
  key: z.string(),
  action: z.enum(EMcpTaskLinkAction),
})

export const sessionAnswerMcpTaskOutputSchema = z.strictObject({ answered: z.boolean() })

export type SessionAnswerMcpTaskInput = z.infer<typeof sessionAnswerMcpTaskInputSchema>
export type SessionAnswerMcpTaskOutput = z.infer<typeof sessionAnswerMcpTaskOutputSchema>
