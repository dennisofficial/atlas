import { z } from 'zod'

export enum EBrowserAction {
  Tabs = 'tabs',
  Inspect = 'inspect',
  Screenshot = 'screenshot',
  Navigate = 'navigate',
  Click = 'click',
  Hover = 'hover',
  Type = 'type',
  Press = 'press',
  Scroll = 'scroll',
}

const tabId = z.string().min(1)
const coordinate = z.number().nonnegative()
const delta = z.int32()

export const browserInputSchema = z
  .strictObject({
    action: z.enum(EBrowserAction),
    tabId: tabId.optional(),
    x: coordinate.optional(),
    y: coordinate.optional(),
    text: z.string().min(1).optional(),
    key: z.string().min(1).optional(),
    url: z.url({ protocol: /^https?$/ }).optional(),
    deltaX: delta.optional(),
    deltaY: delta.optional(),
  })
  .superRefine((input, context) => {
    const fail = (message: string) => context.addIssue({ code: 'custom', message })
    if (input.action !== EBrowserAction.Tabs && !input.tabId) fail('Use tabs to get a tabId first.')
    if ((input.x === undefined) !== (input.y === undefined)) fail('Supply both x and y.')
    switch (input.action) {
      case EBrowserAction.Click:
      case EBrowserAction.Hover:
        if (input.x === undefined) fail('Supply the target x and y in CSS pixels.')
        break
      case EBrowserAction.Scroll:
        if (!input.deltaX && !input.deltaY) fail('Supply a nonzero deltaX or deltaY.')
        break
      case EBrowserAction.Navigate:
        if (!input.url) fail('Supply an HTTP or HTTPS URL.')
        break
      case EBrowserAction.Type:
        if (!input.text) fail('Supply text to insert.')
        break
      case EBrowserAction.Press:
        if (!input.key) fail('Supply the key to press.')
        break
    }
  })

export const browserRequestSchema = z.strictObject({
  sessionId: z.string().min(1),
  callId: z.string().min(1),
  input: browserInputSchema,
})

export const browserActivitySchema = z.strictObject({ tabId, host: z.string() })

export const browserResultSchema = browserActivitySchema.partial().extend({
  ok: z.boolean(),
  message: z.string(),
  jpeg: z.string().min(1).optional(),
})

export type BrowserInput = z.infer<typeof browserInputSchema>
export type BrowserRequest = z.infer<typeof browserRequestSchema>
export type BrowserActivity = z.infer<typeof browserActivitySchema>
export type BrowserResult = z.infer<typeof browserResultSchema>
