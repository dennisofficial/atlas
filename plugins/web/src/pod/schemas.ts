import { z } from 'zod'

import { EPageFormat, MAX_TIMEOUT_SECONDS } from './format'
import { EFreshness } from './search/contract'

const DEFAULT_COUNT = 8

const MAX_COUNT = 20

export const webFetchInputSchema = z.strictObject({
  url: z.string().min(1),
  format: z.enum(EPageFormat).default(EPageFormat.Markdown),
  pattern: z.string().min(1).optional(),
  timeout: z.number().int().positive().max(MAX_TIMEOUT_SECONDS).optional(),
  selector: z.string().min(1).optional(),
  remove: z.string().min(1).optional(),
  waitFor: z.string().min(1).optional(),
  render: z.boolean().optional(),
  page: z.number().int().positive().optional(),
})

export const webSearchInputSchema = z.strictObject({
  query: z.string().min(1),
  count: z.number().int().positive().max(MAX_COUNT).default(DEFAULT_COUNT),
  site: z.string().min(1).optional(),
  fresh: z.enum(EFreshness).optional(),
  gl: z.string().length(2).optional(),
})
