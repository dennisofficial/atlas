import { z } from 'zod'

export const MAX_BROWSER_HISTORY = 50

export const BROWSER_NEW_TAB_URL = 'atlas://new-tab'

export const browserViewportSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('full') }),
  z.strictObject({
    kind: z.literal('fixed'),
    width: z.number().positive(),
    height: z.number().positive(),
  }),
])
export type BrowserViewport = z.infer<typeof browserViewportSchema>

export const browserFrameLoadSchema = z.strictObject({
  url: z.string().max(20_000),
  seq: z.number().int().min(0),
})
export type BrowserFrameLoad = z.infer<typeof browserFrameLoadSchema>

export const browserTabSchema = z
  .strictObject({
    id: z.string().min(1).max(200),
    history: z.array(z.string().max(20_000)).min(1).max(MAX_BROWSER_HISTORY),
    index: z.number().int().min(0),
    load: browserFrameLoadSchema.optional(),
    sleptAt: z.number().int().min(0).optional(),
    viewport: browserViewportSchema,
    title: z.string().max(2_000).optional(),
  })
  .refine((tab) => tab.index < tab.history.length, 'index names a history entry')
export type BrowserTabState = z.infer<typeof browserTabSchema>

export const browserWorkspaceStateSchema = z
  .strictObject({
    tabs: z.array(browserTabSchema).max(500),
    activeId: z.string().min(1).max(200).optional(),
    nextId: z.number().int().min(1),
  })
  .refine(
    (state) => new Set(state.tabs.map((tab) => tab.id)).size === state.tabs.length,
    'tab ids are unique',
  )
  .refine(
    (state) => state.activeId === undefined || state.tabs.some((tab) => tab.id === state.activeId),
    'active id names an existing tab',
  )
export type BrowserWorkspaceState = z.infer<typeof browserWorkspaceStateSchema>

const sessionIdSchema = z.string().min(1).max(200)

export const sessionBrowserGetInputSchema = z.strictObject({ sessionId: sessionIdSchema })
export type SessionBrowserGetInput = z.infer<typeof sessionBrowserGetInputSchema>

export const sessionBrowserPutInputSchema = z.strictObject({
  sessionId: sessionIdSchema,
  state: browserWorkspaceStateSchema,
})
export type SessionBrowserPutInput = z.infer<typeof sessionBrowserPutInputSchema>

export const sessionBrowserSchema = z.strictObject({
  state: browserWorkspaceStateSchema,
  updatedAt: z.iso.datetime(),
})
export type SessionBrowser = z.infer<typeof sessionBrowserSchema>

export const sessionBrowserGetOutputSchema = z.strictObject({
  browser: sessionBrowserSchema.nullable(),
})
export type SessionBrowserGetOutput = z.infer<typeof sessionBrowserGetOutputSchema>
