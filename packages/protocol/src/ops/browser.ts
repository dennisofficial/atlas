import { z } from 'zod'

import { browserFileSchema, browserInputSchema, browserResultSchema } from '../browser-action'
import { okResultSchema } from './result'

export const SANDBOX_TAB_PREFIX = 'sbx-'
export const BROWSER_ACTION_TIMEOUT_MS = 60_000
export const BROWSER_ACT_DEADLINE_MS = BROWSER_ACTION_TIMEOUT_MS + 5_000
const REDACTED = '[redacted]'

export const browserEnsureOpSchema = z.object({ op: z.literal('browser.ensure') }).strict()
export const browserStopOpSchema = z.object({ op: z.literal('browser.stop') }).strict()

export const browserActOpSchema = z
  .object({
    op: z.literal('browser.act'),
    sessionId: z.string().min(1),
    input: browserInputSchema,
    files: z.array(browserFileSchema).optional(),
  })
  .strict()

export const browserActedSchema = browserResultSchema.omit({ signIns: true })

export const browserEndpointSchema = z
  .object({
    cdpUrl: z.string().min(1),
    reused: z.boolean(),
    filesDir: z.string().min(1),
  })
  .strict()

export const browserStoppedSchema = z.object({ stopped: z.boolean() }).strict()

export const browserOpSchemas = [
  browserEnsureOpSchema,
  browserStopOpSchema,
  browserActOpSchema,
] as const

export const browserResultSchemas = [
  okResultSchema({ op: 'browser.ensure', value: browserEndpointSchema }),
  okResultSchema({ op: 'browser.stop', value: browserStoppedSchema }),
  okResultSchema({ op: 'browser.act', value: browserActedSchema }),
] as const

export type BrowserEnsureOp = z.infer<typeof browserEnsureOpSchema>
export type BrowserStopOp = z.infer<typeof browserStopOpSchema>
export type BrowserEndpoint = z.infer<typeof browserEndpointSchema>
export type BrowserStopped = z.infer<typeof browserStoppedSchema>
export type BrowserActOp = z.infer<typeof browserActOpSchema>
export type BrowserActed = z.infer<typeof browserActedSchema>

const redactedFields = <Fields extends { text?: string | undefined; script?: string | undefined }>(
  fields: Fields,
): Fields => ({
  ...fields,
  ...(fields.text === undefined ? {} : { text: REDACTED }),
  ...(fields.script === undefined ? {} : { script: REDACTED }),
})

export const redactedBrowserAct = (op: BrowserActOp): BrowserActOp => ({
  ...op,
  input: {
    ...redactedFields(op.input),
    ...(op.input.steps === undefined ? {} : { steps: op.input.steps.map(redactedFields) }),
  },
  ...(op.files === undefined
    ? {}
    : { files: op.files.map((file) => ({ ...file, base64: REDACTED })) }),
})
