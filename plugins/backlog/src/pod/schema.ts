import {
  BACKLOG_AREA_MAX,
  BACKLOG_EVIDENCE_MAX,
  BACKLOG_NOTE_MAX,
  BACKLOG_OPTION_MAX,
  BACKLOG_OPTIONS_MAX,
  BACKLOG_OPTIONS_MIN,
  BACKLOG_PATH_MAX,
  BACKLOG_PROBLEM_MAX,
  BACKLOG_REPORT_MAX,
  BACKLOG_TITLE_MAX,
  EBacklogState,
} from '@dltech/atlas-core'
import { EBacklogRoutineWord } from '@dltech/atlas-plugin-sdk'
import {
  backlogBasisInputSchema,
  backlogPlaceSchema,
  backlogPullRequestRefSchema,
} from '@dltech/atlas-protocol'
import { z } from 'zod'

export enum EBacklogAction {
  List = 'list',
  Read = 'read',
  Add = 'add',
  Update = 'update',
  Claim = 'claim',
  Release = 'release',
  Ask = 'ask',
}

const noteSchema = z.string().trim().min(1).max(BACKLOG_NOTE_MAX)
const optionSchema = z.string().trim().min(1).max(BACKLOG_OPTION_MAX)
const pathSchema = z.string().trim().min(1).max(BACKLOG_PATH_MAX)

const backlogInputBase = z.strictObject({
  action: z.enum(EBacklogAction),
  item: z.number().int().positive().optional(),
  query: z.string().trim().min(1).max(400).optional(),
  states: z.array(z.enum(EBacklogState)).min(1).optional(),
  routine: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(BACKLOG_TITLE_MAX).optional(),
  problem: z.string().trim().min(1).max(BACKLOG_PROBLEM_MAX).optional(),
  evidence: z.string().trim().max(BACKLOG_EVIDENCE_MAX).optional(),
  report: z.string().trim().max(BACKLOG_REPORT_MAX).optional(),
  place: backlogPlaceSchema.optional(),
  pullRequest: backlogPullRequestRefSchema.optional(),
  state: z.enum([EBacklogState.Dropped, EBacklogState.Shipped, EBacklogState.Found]).optional(),
  reason: noteSchema.optional(),
  basis: backlogBasisInputSchema.optional(),
  note: noteSchema.optional(),
  area: z.array(pathSchema).min(1).max(BACKLOG_AREA_MAX).optional(),
  question: noteSchema.optional(),
  options: z.array(optionSchema).min(BACKLOG_OPTIONS_MIN).max(BACKLOG_OPTIONS_MAX).optional(),
  recommended: optionSchema.optional(),
  why: noteSchema.optional(),
})

export type BacklogInput = z.output<typeof backlogInputBase>

const REQUIRED: Record<EBacklogAction, readonly (keyof BacklogInput)[]> = {
  [EBacklogAction.List]: [],
  [EBacklogAction.Read]: ['item'],
  [EBacklogAction.Add]: ['title', 'problem'],
  [EBacklogAction.Update]: ['item'],
  [EBacklogAction.Claim]: ['item', 'area'],
  [EBacklogAction.Release]: ['item'],
  [EBacklogAction.Ask]: ['item', 'question', 'options', 'recommended', 'why'],
}

const CHANGED: readonly (keyof BacklogInput)[] = [
  'title',
  'problem',
  'evidence',
  'report',
  'routine',
  'place',
  'pullRequest',
  'state',
]

const OPTIONAL: Record<EBacklogAction, readonly (keyof BacklogInput)[]> = {
  [EBacklogAction.List]: ['query', 'states', 'routine'],
  [EBacklogAction.Read]: [],
  [EBacklogAction.Add]: ['evidence', 'report', 'routine', 'place'],
  [EBacklogAction.Update]: [...CHANGED, 'reason', 'basis', 'note'],
  [EBacklogAction.Claim]: [],
  [EBacklogAction.Release]: ['note'],
  [EBacklogAction.Ask]: [],
}

type Issue = { path?: string; message: string }

const foreignIssuesOf = (input: BacklogInput): Issue[] => {
  const { action, ...given } = input
  const taken: readonly string[] = [...REQUIRED[action], ...OPTIONAL[action]]
  return Object.entries(given)
    .filter(([field, value]) => value !== undefined && !taken.includes(field))
    .map(([field]) => ({ path: field, message: `action "${action}" does not take ${field}` }))
}

const updateIssuesOf = (input: BacklogInput): Issue[] => {
  const issues: Issue[] = []
  if (CHANGED.every((field) => input[field] === undefined)) {
    issues.push({
      message: `action "update" changes nothing: pass at least one of ${CHANGED.join(', ')} beside item`,
    })
  }
  const dropped = input.state === EBacklogState.Dropped
  if (dropped && input.reason === undefined) {
    issues.push({ path: 'reason', message: 'state "dropped" needs reason' })
  }
  if (!dropped && input.reason !== undefined) {
    issues.push({ path: 'reason', message: 'reason goes with state "dropped" only' })
  }
  if (!dropped && input.basis !== undefined) {
    issues.push({ path: 'basis', message: 'basis goes with state "dropped" only' })
  }
  if (input.note !== undefined && (input.state === undefined || dropped)) {
    issues.push({ path: 'note', message: 'update takes note with state "shipped" or "found" only' })
  }
  return issues
}

const askIssuesOf = ({ options, recommended }: BacklogInput): Issue[] => {
  if (options === undefined) return []
  const issues: Issue[] = []
  if (new Set(options).size !== options.length) {
    issues.push({ path: 'options', message: 'each option must be different' })
  }
  if (recommended !== undefined && !options.includes(recommended)) {
    issues.push({ path: 'recommended', message: 'recommended must be one of options' })
  }
  return issues
}

const routineIssuesOf = ({ action, routine }: BacklogInput): Issue[] => {
  if (action === EBacklogAction.List || routine !== EBacklogRoutineWord.All) return []
  return [{ path: 'routine', message: `routine "${routine}" works with action "list" only` }]
}

const fieldIssuesOf = (input: BacklogInput): Issue[] => {
  const missing = REQUIRED[input.action]
    .filter((field) => input[field] === undefined)
    .map((field) => ({ path: field, message: `action "${input.action}" needs ${field}` }))
  return [...missing, ...foreignIssuesOf(input)]
}

const issuesOf = (input: BacklogInput): Issue[] => {
  const fields = fieldIssuesOf(input)
  if (input.action === EBacklogAction.Update) {
    return [...fields, ...updateIssuesOf(input), ...routineIssuesOf(input)]
  }
  if (input.action === EBacklogAction.Ask) return [...fields, ...askIssuesOf(input)]
  return [...fields, ...routineIssuesOf(input)]
}

export const backlogInputSchema = backlogInputBase.superRefine((input, ctx) => {
  for (const issue of issuesOf(input)) {
    ctx.addIssue({
      code: 'custom',
      message: issue.message,
      ...(issue.path === undefined ? {} : { path: [issue.path] }),
    })
  }
})
