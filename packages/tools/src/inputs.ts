import { z } from 'zod'

export const filePathSchema = z.string().min(1)

export const readInputSchema = z.strictObject({
  path: filePathSchema,
  offset: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).optional(),
})

export const writeInputSchema = z.strictObject({
  path: filePathSchema,
  content: z.string(),
})

export const editInputSchema = z.strictObject({
  path: filePathSchema,
  oldString: z.string(),
  newString: z.string(),
  replaceAll: z.boolean().optional(),
})

export const multiEditInputSchema = z.strictObject({
  path: filePathSchema,
  edits: z
    .array(
      z.strictObject({
        oldString: z.string(),
        newString: z.string(),
        replaceAll: z.boolean().optional(),
      }),
    )
    .min(1),
})

export const MAXIMUM_GREP_HEAD_LIMIT = 1_000

export const grepInputSchema = z.strictObject({
  pattern: z.string().min(1),
  path: filePathSchema.optional(),
  glob: z.string().optional(),
  caseInsensitive: z.boolean().optional(),
  context: z.number().int().min(0).max(20).optional(),
  headLimit: z.number().int().min(1).max(MAXIMUM_GREP_HEAD_LIMIT).optional(),
  offset: z.number().int().min(0).optional(),
})

export const globInputSchema = z.strictObject({
  pattern: z.string().min(1),
  path: filePathSchema.optional(),
})
