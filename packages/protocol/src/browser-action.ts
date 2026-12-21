import { z } from 'zod'

import { EBrowserAction, EMouseButton, coordinate, delta, ref, tabId } from './browser-action-kinds'
import { refineBrowserInput, refineBrowserStep } from './browser-action-rules'

export { EBrowserAction, EMouseButton } from './browser-action-kinds'

const url = z.url({ protocol: /^https?$/ }).optional()

const sharedFields = {
  tabId: tabId.optional(),
  ref: ref.optional(),
  role: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  x: coordinate.optional(),
  y: coordinate.optional(),
  text: z.string().optional(),
  key: z.string().min(1).optional(),
  url,
  deltaX: delta.optional(),
  deltaY: delta.optional(),
  full: z.boolean().optional(),
  offset: z.int().min(0).max(100_000).optional(),
  button: z.enum(EMouseButton).optional(),
  count: z.int().min(1).max(3).optional(),
  toRef: ref.optional(),
  toX: coordinate.optional(),
  toY: coordinate.optional(),
  gone: z.boolean().optional(),
  networkIdle: z.boolean().optional(),
  urlIncludes: z.string().min(1).optional(),
  timeoutMs: z.int().min(1).max(30_000).optional(),
  script: z.string().min(1).optional(),
  clear: z.boolean().optional(),
  accept: z.boolean().optional(),
}

const STEP_ACTIONS = [
  EBrowserAction.Snapshot,
  EBrowserAction.Inspect,
  EBrowserAction.Read,
  EBrowserAction.Navigate,
  EBrowserAction.Click,
  EBrowserAction.Hover,
  EBrowserAction.Fill,
  EBrowserAction.Type,
  EBrowserAction.Select,
  EBrowserAction.Press,
  EBrowserAction.Scroll,
  EBrowserAction.Back,
  EBrowserAction.Forward,
  EBrowserAction.Reload,
  EBrowserAction.Close,
  EBrowserAction.Wait,
  EBrowserAction.Eval,
  EBrowserAction.Console,
  EBrowserAction.Network,
  EBrowserAction.Dialog,
  EBrowserAction.Drag,
] as const

export const browserStepSchema = z
  .strictObject({ action: z.enum(STEP_ACTIONS), ...sharedFields })
  .superRefine((input, context) => refineBrowserStep({ input, context }))

export const browserInputSchema = z
  .strictObject({
    action: z.enum(EBrowserAction),
    ...sharedFields,
    paths: z.array(z.string().min(1)).min(1).max(10).optional(),
    steps: z.array(browserStepSchema).min(1).max(20).optional(),
  })
  .superRefine((input, context) => refineBrowserInput({ input, context, requireTab: true }))

export const browserFileSchema = z.strictObject({
  name: z.string().min(1),
  mimeType: z.string().min(1),
  base64: z.string(),
})

export const browserRequestSchema = z.strictObject({
  sessionId: z.string().min(1),
  callId: z.string().min(1),
  input: browserInputSchema,
  files: z.array(browserFileSchema).optional(),
})

export const browserActivitySchema = z.strictObject({ tabId, host: z.string() })

export const browserResultSchema = browserActivitySchema.partial().extend({
  ok: z.boolean(),
  message: z.string(),
  jpeg: z.string().min(1).optional(),
})

export type BrowserInput = z.infer<typeof browserInputSchema>
export type BrowserStep = z.infer<typeof browserStepSchema>
export type BrowserFile = z.infer<typeof browserFileSchema>
export type BrowserRequest = z.infer<typeof browserRequestSchema>
export type BrowserActivity = z.infer<typeof browserActivitySchema>
export type BrowserResult = z.infer<typeof browserResultSchema>
