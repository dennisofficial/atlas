import { backlogEntrySchema, backlogItemSchema, EBacklogRefusal } from '@dltech/atlas-core'
import { z } from 'zod'

const names = {
  routineName: z.string().nullable(),
  holderTitle: z.string().nullable(),
}

export const backlogItemViewSchema = backlogItemSchema.extend(names)

export const backlogItemSummarySchema = backlogItemSchema
  .omit({ problem: true, evidence: true })
  .extend(names)

export const backlogEntryViewSchema = backlogEntrySchema.extend({
  sessionTitle: z.string().nullable(),
})

export const backlogListOutputSchema = z.strictObject({
  items: z.array(backlogItemSummarySchema),
  total: z.number().int().min(0),
})

export const backlogReadOutputSchema = z.strictObject({
  item: backlogItemViewSchema,
  entries: z.array(backlogEntryViewSchema),
})

export const backlogRefusedSchema = z.strictObject({
  ok: z.literal(false),
  refusal: z.enum(EBacklogRefusal),
  message: z.string().min(1),
  holder: z.strictObject({ sessionId: z.string().min(1), title: z.string().nullable() }).nullable(),
  item: backlogItemViewSchema,
})

export const backlogOutcomeSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), item: backlogItemViewSchema }),
  backlogRefusedSchema,
])

export type BacklogItemView = z.infer<typeof backlogItemViewSchema>
export type BacklogItemSummary = z.infer<typeof backlogItemSummarySchema>
export type BacklogEntryView = z.infer<typeof backlogEntryViewSchema>
export type BacklogListOutput = z.infer<typeof backlogListOutputSchema>
export type BacklogReadOutput = z.infer<typeof backlogReadOutputSchema>
export type BacklogOutcome = z.infer<typeof backlogOutcomeSchema>
