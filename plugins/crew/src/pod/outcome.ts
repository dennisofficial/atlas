import { messageOf, type ToolOutcome } from '@dltech/atlas-core'

export const crewRefusal = (error: unknown): ToolOutcome => ({
  ok: false,
  reason: messageOf(error),
})
