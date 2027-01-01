import { z } from 'zod'

export * from './backlog'
export * from './backlog-inputs'
export * from './factory'
export * from './routine-kpis'
export * from './routines'
export * from './session-changes'
export * from './session-inputs'
export * from './session-pod'
export * from './session-status'
export * from './session-summary'
export * from './session-view'

export const hostExposePortInputSchema = z.strictObject({
  threadId: z.string().min(1),
  port: z.number().int().min(1).max(65_535),
})

export const hostExposePortOutputSchema = z.strictObject({
  url: z.string().min(1),
  tunnelToken: z.string().min(1),
})

export type HostExposePortInput = z.infer<typeof hostExposePortInputSchema>
export type HostExposePortOutput = z.infer<typeof hostExposePortOutputSchema>

export const accountMeOutputSchema = z.strictObject({
  userId: z.string(),
  email: z.string(),
  active: z.boolean(),
})

export type AccountMeOutput = z.infer<typeof accountMeOutputSchema>
