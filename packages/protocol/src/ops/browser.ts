import { z } from 'zod'

import { okResultSchema } from './result'

export const browserEnsureOpSchema = z.object({ op: z.literal('browser.ensure') }).strict()
export const browserStopOpSchema = z.object({ op: z.literal('browser.stop') }).strict()

export const browserEndpointSchema = z
  .object({
    cdpUrl: z.string().min(1),
    reused: z.boolean(),
    filesDir: z.string().min(1),
  })
  .strict()

export const browserStoppedSchema = z.object({ stopped: z.boolean() }).strict()

export const browserOpSchemas = [browserEnsureOpSchema, browserStopOpSchema] as const

export const browserResultSchemas = [
  okResultSchema({ op: 'browser.ensure', value: browserEndpointSchema }),
  okResultSchema({ op: 'browser.stop', value: browserStoppedSchema }),
] as const

export type BrowserEnsureOp = z.infer<typeof browserEnsureOpSchema>
export type BrowserStopOp = z.infer<typeof browserStopOpSchema>
export type BrowserEndpoint = z.infer<typeof browserEndpointSchema>
export type BrowserStopped = z.infer<typeof browserStoppedSchema>
