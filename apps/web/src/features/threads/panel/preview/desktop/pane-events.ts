import { z } from 'zod'

const paneHistorySchema = z.object({
  entries: z.array(z.string()),
  index: z.number().int().min(0),
})

const paneTargetSchema = z.object({ id: z.string().min(1) })

const paneStateSchema = paneTargetSchema.extend({
  kind: z.literal('state'),
  url: z.string(),
  title: z.string(),
  favicon: z.string().nullish(),
  loading: z.boolean(),
  canGoBack: z.boolean(),
  canGoForward: z.boolean(),
  history: paneHistorySchema,
  error: z.string().nullable(),
  crashed: z.boolean(),
})

const panePopupSchema = paneTargetSchema.extend({
  kind: z.literal('popup'),
  openerId: z.string().min(1),
  url: z.string(),
})

const paneOpenedSchema = paneTargetSchema.extend({
  kind: z.literal('opened'),
  url: z.string(),
})

const paneClosedSchema = paneTargetSchema.extend({ kind: z.literal('closed') })

const paneDiscardedSchema = paneTargetSchema.extend({ kind: z.literal('discarded') })

const paneFindResultSchema = paneTargetSchema.extend({
  kind: z.literal('find-result'),
  text: z.string(),
  activeMatchOrdinal: z.number().int().min(0),
  matches: z.number().int().min(0),
  finalUpdate: z.boolean(),
})

export const paneEventSchema = z.discriminatedUnion('kind', [
  paneStateSchema,
  panePopupSchema,
  paneOpenedSchema,
  paneClosedSchema,
  paneDiscardedSchema,
  paneFindResultSchema,
])

export type PaneEvent = z.infer<typeof paneEventSchema>
export type PaneEventState = Extract<PaneEvent, { kind: 'state' }>
export type PaneEventPopup = Extract<PaneEvent, { kind: 'popup' }>
export type PaneEventOpened = Extract<PaneEvent, { kind: 'opened' }>
export type PaneEventFindResult = Extract<PaneEvent, { kind: 'find-result' }>
export type PaneHistory = z.infer<typeof paneHistorySchema>

export function parsePaneEvent(raw: unknown): PaneEvent | null {
  const result = paneEventSchema.safeParse(raw)
  return result.success ? result.data : null
}
