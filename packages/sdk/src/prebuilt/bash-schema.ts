import { z } from 'zod'

export const bashInputSchema = z.object({
  command: z.string().min(1).describe('The command line to run.'),
  description: z.string().min(1).optional().describe('What the command does, in a few words.'),
  workdir: z
    .string()
    .min(1)
    .optional()
    .describe('The directory to run in, relative to the root. Defaults to the root.'),
  timeoutMs: z.number().int().positive().optional().describe('Kill the command after this long.'),
})
