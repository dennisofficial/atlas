import { EMcpTaskStatus } from '@dltech/atlas-core'
import { z } from 'zod'

export const sessionMcpTaskSchema = z.strictObject({
  id: z.string().min(1),
  threadId: z.string().min(1),
  toolCallId: z.string().min(1),
  server: z.string().min(1),
  tool: z.string().min(1),
  status: z.enum(EMcpTaskStatus),
  statusMessage: z.string().optional(),
  startedAt: z.string().min(1),
})

export type SessionMcpTask = z.infer<typeof sessionMcpTaskSchema>

export const sessionStopMcpTaskInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  taskId: z.string().min(1),
})

export const sessionStopMcpTaskOutputSchema = z.strictObject({ stopped: z.boolean() })

export type SessionStopMcpTaskInput = z.infer<typeof sessionStopMcpTaskInputSchema>
export type SessionStopMcpTaskOutput = z.infer<typeof sessionStopMcpTaskOutputSchema>
