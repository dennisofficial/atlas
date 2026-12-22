import { messageOf, type ToolOutcome } from '@dltech/atlas-core'

export const routineRefusal = (error: unknown): ToolOutcome => ({
  ok: false,
  reason: messageOf(error),
})

export const failed = (reason: string): ToolOutcome => ({ ok: false, reason })

export const done = (args: { text: string; output: unknown }): ToolOutcome => ({
  ok: true,
  output: args.output,
  modelText: args.text,
})
