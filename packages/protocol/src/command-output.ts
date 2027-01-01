import { z } from 'zod'

export const COMMAND_OUTPUT_WATCH_CHANNEL = 'atlas_command_output_watch'

export const COMMAND_OUTPUT_TAIL_CHARACTERS = 32_000

export const commandOutputInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  callId: z.string().min(1),
})

export type CommandOutputInput = z.infer<typeof commandOutputInputSchema>

const commandOutputSeenSchema = z.strictObject({
  source: z.string().min(1),
  end: z.number().int().min(0),
})

export const commandOutputWatchSchema = commandOutputInputSchema.extend({
  watcherId: z.string().min(1),
  ttlMs: z.number().int().positive(),
  seen: commandOutputSeenSchema.optional(),
})

export type CommandOutputWatch = z.infer<typeof commandOutputWatchSchema>

export const commandOutputChannel = (args: CommandOutputInput): string =>
  `atlas:command-output:${args.sessionId}:${args.callId}`

export const commandOutputFrameSchema = z.strictObject({
  epoch: z.number().int().min(0),
  source: z.string().min(1),
  offset: z.number().int().min(0),
  text: z.string(),
})

export type CommandOutputFrame = z.infer<typeof commandOutputFrameSchema>

const isCommandOutputStream = (value: unknown): value is AsyncIterable<CommandOutputFrame> =>
  typeof (value as { [Symbol.asyncIterator]?: unknown })[Symbol.asyncIterator] === 'function'

export const commandOutputStreamSchema =
  z.custom<AsyncIterable<CommandOutputFrame>>(isCommandOutputStream)
