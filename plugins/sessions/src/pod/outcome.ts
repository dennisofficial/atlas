import { messageOf, type ToolOutcome } from '@dltech/atlas-core'

export const sessionsRefusal = (error: unknown): ToolOutcome => ({
  ok: false,
  reason: messageOf(error),
})
