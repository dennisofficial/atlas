import { z } from 'zod'

export enum EBrowserAction {
  Tabs = 'tabs',
  Open = 'open',
  Snapshot = 'snapshot',
  Inspect = 'inspect',
  Screenshot = 'screenshot',
  Navigate = 'navigate',
  Click = 'click',
  Hover = 'hover',
  Fill = 'fill',
  Type = 'type',
  Select = 'select',
  Press = 'press',
  Scroll = 'scroll',
}

const tabId = z.string().min(1)
const coordinate = z.number().nonnegative()
const delta = z.int32()
const ref = z
  .string()
  .regex(/^@?e\d+$/, 'Use a ref from the snapshot, such as e3.')
  .overwrite((value) => value.replace(/^@/, ''))

const REF_ACTIONS = new Set([
  EBrowserAction.Click,
  EBrowserAction.Hover,
  EBrowserAction.Fill,
  EBrowserAction.Select,
  EBrowserAction.Scroll,
  EBrowserAction.Snapshot,
  EBrowserAction.Inspect,
])

export const browserInputSchema = z
  .strictObject({
    action: z.enum(EBrowserAction),
    tabId: tabId.optional(),
    ref: ref.optional(),
    x: coordinate.optional(),
    y: coordinate.optional(),
    text: z.string().optional(),
    key: z.string().min(1).optional(),
    url: z.url({ protocol: /^https?$/ }).optional(),
    deltaX: delta.optional(),
    deltaY: delta.optional(),
    full: z.boolean().optional(),
  })
  .superRefine((input, context) => {
    const fail = (message: string) => context.addIssue({ code: 'custom', message })
    if (
      input.action !== EBrowserAction.Tabs &&
      input.action !== EBrowserAction.Open &&
      !input.tabId
    )
      fail('Use tabs to get a tabId first, or open with a url.')
    if (input.ref !== undefined && !REF_ACTIONS.has(input.action))
      fail('Use a ref with click, hover, fill, select, scroll or snapshot. Focus the field first.')
    if ((input.x === undefined) !== (input.y === undefined)) fail('Supply both x and y.')
    if (
      input.full !== undefined &&
      input.action !== EBrowserAction.Snapshot &&
      input.action !== EBrowserAction.Inspect
    )
      fail('full applies to snapshot only.')
    switch (input.action) {
      case EBrowserAction.Click:
      case EBrowserAction.Hover:
        if (input.ref !== undefined && input.x !== undefined)
          fail('Use a ref or x and y, not both.')
        if (input.ref === undefined && input.x === undefined)
          fail('Supply a ref from the snapshot, or the target x and y in CSS pixels.')
        break
      case EBrowserAction.Fill:
        if (input.ref === undefined) fail('Supply the field ref from the snapshot.')
        if (input.text === undefined) fail('Supply the text to fill, or empty text to clear it.')
        break
      case EBrowserAction.Select:
        if (input.ref === undefined) fail('Supply the select ref from the snapshot.')
        if (input.text === undefined || input.text === '')
          fail('Supply the option value or label to select.')
        break
      case EBrowserAction.Scroll:
        if (input.ref === undefined && !input.deltaX && !input.deltaY)
          fail('Supply a nonzero deltaX or deltaY, or a ref to scroll into view.')
        break
      case EBrowserAction.Navigate:
        if (!input.url) fail('Supply an HTTP or HTTPS URL.')
        break
      case EBrowserAction.Open:
        if (!input.url) fail('Supply the HTTP or HTTPS URL to open.')
        if (input.tabId !== undefined) fail('open starts a new tab, so leave out tabId.')
        if (
          input.text !== undefined ||
          input.key !== undefined ||
          input.x !== undefined ||
          input.y !== undefined ||
          input.deltaX !== undefined ||
          input.deltaY !== undefined
        )
          fail('open takes only the action and its url.')
        break
      case EBrowserAction.Type:
        if (!input.text) fail('Supply text to insert.')
        break
      case EBrowserAction.Press:
        if (!input.key) fail('Supply the key to press.')
        break
      case EBrowserAction.Tabs:
      case EBrowserAction.Snapshot:
      case EBrowserAction.Inspect:
      case EBrowserAction.Screenshot:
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
