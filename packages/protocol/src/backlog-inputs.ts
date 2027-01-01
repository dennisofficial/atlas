import {
  BACKLOG_AREA_MAX,
  BACKLOG_COMMIT_MAX,
  BACKLOG_EVIDENCE_MAX,
  BACKLOG_NOTE_MAX,
  BACKLOG_OPTION_MAX,
  BACKLOG_PATH_MAX,
  BACKLOG_PROBLEM_MAX,
  BACKLOG_REPORT_MAX,
  BACKLOG_TITLE_MAX,
  EBacklogEnd,
  EBacklogState,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { backlogItemViewSchema, backlogRefusedSchema } from './backlog'

const numberSchema = z.number().int().positive()
const noteSchema = z.string().trim().min(1).max(BACKLOG_NOTE_MAX)
const itemKey = { projectId: z.string().min(1), number: numberSchema }

const textFields = {
  title: z.string().trim().min(1).max(BACKLOG_TITLE_MAX),
  routineId: z.string().min(1).nullable().optional(),
  problem: z.string().trim().max(BACKLOG_PROBLEM_MAX),
  evidence: z.string().trim().max(BACKLOG_EVIDENCE_MAX).optional(),
  report: z.string().trim().max(BACKLOG_REPORT_MAX).optional(),
}

export const backlogBasisInputSchema = z.strictObject({
  commit: z
    .string()
    .trim()
    .regex(/^[0-9a-f]+$/i, 'give the commit as a hash')
    .max(BACKLOG_COMMIT_MAX)
    .nullable(),
  files: z.array(z.string().trim().min(1).max(BACKLOG_PATH_MAX)).min(1).max(BACKLOG_AREA_MAX),
})

export const backlogPlaceSchema = z.union([
  z.enum(EBacklogEnd),
  z.strictObject({ before: numberSchema }),
  z.strictObject({ after: numberSchema }),
])

export const backlogListInputSchema = z.strictObject({
  projectId: z.string().min(1),
  states: z.array(z.enum(EBacklogState)).min(1).optional(),
  routineId: z.string().min(1).nullable().optional(),
  query: z.string().trim().max(400).optional(),
  limit: z.number().int().min(1).optional(),
})

export const backlogReadInputSchema = z.strictObject(itemKey)

export const backlogAddInputSchema = z.strictObject({
  projectId: z.string().min(1),
  ...textFields,
  place: backlogPlaceSchema.optional(),
})

export const backlogTargetStateSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal(EBacklogState.Dropped),
    reason: noteSchema,
    basis: backlogBasisInputSchema.optional(),
  }),
  z.strictObject({ state: z.literal(EBacklogState.Shipped), note: noteSchema.optional() }),
  z.strictObject({ state: z.literal(EBacklogState.Found), note: noteSchema.optional() }),
])

export const backlogPullRequestRefSchema = z.strictObject({
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  number: z.int().positive(),
})

export const backlogUpdateInputSchema = z
  .strictObject({
    ...itemKey,
    title: textFields.title.optional(),
    routineId: textFields.routineId,
    problem: textFields.problem.optional(),
    evidence: textFields.evidence,
    report: textFields.report,
    place: backlogPlaceSchema.optional(),
    pullRequest: backlogPullRequestRefSchema.optional(),
    to: backlogTargetStateSchema.optional(),
  })
  .refine(
    ({ projectId: _projectId, number: _number, ...fields }) =>
      Object.values(fields).some((field) => field !== undefined),
    'an update needs at least one field to change',
  )

export const backlogAnswerInputSchema = z.strictObject({
  ...itemKey,
  askedAt: z.string().min(1),
  option: z.string().min(1).max(BACKLOG_OPTION_MAX).optional(),
  text: noteSchema.optional(),
})

export const backlogAnswerOutputSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    item: backlogItemViewSchema,
    sessionId: z.string().min(1).nullable(),
  }),
  backlogRefusedSchema,
])

export const backlogReleaseInputSchema = z.strictObject({ ...itemKey, note: noteSchema.optional() })

const modelFields = {
  model: z.string().min(1).optional(),
  effort: z.string().min(1).optional(),
  fast: z.boolean().optional(),
}

export const backlogStartInputSchema = z.strictObject({
  ...itemKey,
  ...modelFields,
  text: noteSchema.optional(),
})

export const backlogTalkInputSchema = z.strictObject({
  ...itemKey,
  ...modelFields,
  text: noteSchema,
})

export const backlogStartOutputSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    item: backlogItemViewSchema,
    sessionId: z.string().min(1),
    mainThreadId: z.string().min(1),
  }),
  backlogRefusedSchema,
])

export type BacklogListInput = z.infer<typeof backlogListInputSchema>
export type BacklogReadInput = z.infer<typeof backlogReadInputSchema>
export type BacklogAddInput = z.infer<typeof backlogAddInputSchema>
export type BacklogTargetState = z.infer<typeof backlogTargetStateSchema>
export type BacklogUpdateInput = z.infer<typeof backlogUpdateInputSchema>
export type BacklogAnswerInput = z.infer<typeof backlogAnswerInputSchema>
export type BacklogAnswerOutput = z.infer<typeof backlogAnswerOutputSchema>
export type BacklogTalkInput = z.infer<typeof backlogTalkInputSchema>
export type BacklogReleaseInput = z.infer<typeof backlogReleaseInputSchema>
export type BacklogStartInput = z.infer<typeof backlogStartInputSchema>
export type BacklogStartOutput = z.infer<typeof backlogStartOutputSchema>
