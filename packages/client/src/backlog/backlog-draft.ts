import {
  BACKLOG_EVIDENCE_MAX,
  BACKLOG_PROBLEM_MAX,
  BACKLOG_TITLE_MAX,
  type BacklogDecision,
} from '@dltech/atlas-core'
import type { BacklogItemView } from '@dltech/atlas-protocol'

export type BacklogItemDraft = {
  title: string
  problem: string
  evidence: string
  routineId: string | null
}

export type BacklogSave = { ok: true; body: BacklogItemDraft } | { ok: false; reason: string }

export const backlogDraftOf = (args: {
  item?: BacklogItemView | undefined
  routineId?: string | null | undefined
}): BacklogItemDraft => ({
  title: args.item?.title ?? '',
  problem: args.item?.problem ?? '',
  evidence: args.item?.evidence ?? '',
  routineId: args.item === undefined ? (args.routineId ?? null) : args.item.routineId,
})

export const backlogSaveOf = (draft: BacklogItemDraft): BacklogSave => {
  const title = draft.title.trim()
  const problem = draft.problem.trim()
  const evidence = draft.evidence.trim()
  if (title === '') return { ok: false, reason: 'Give the item a title' }
  if (problem === '') return { ok: false, reason: 'Say what is wrong' }
  if (title.length > BACKLOG_TITLE_MAX) {
    return { ok: false, reason: `Keep the title under ${BACKLOG_TITLE_MAX} characters` }
  }
  if (problem.length > BACKLOG_PROBLEM_MAX) {
    return { ok: false, reason: `Keep the problem under ${BACKLOG_PROBLEM_MAX} characters` }
  }
  if (evidence.length > BACKLOG_EVIDENCE_MAX) {
    return { ok: false, reason: `Keep the evidence under ${BACKLOG_EVIDENCE_MAX} characters` }
  }
  return { ok: true, body: { title, problem, evidence, routineId: draft.routineId } }
}

export const backlogEditOf = (args: {
  before: BacklogItemDraft
  after: BacklogItemDraft
}): Partial<BacklogItemDraft> | undefined => {
  const { before, after } = args
  const changes: Partial<BacklogItemDraft> = {
    ...(after.title === before.title.trim() ? {} : { title: after.title }),
    ...(after.problem === before.problem.trim() ? {} : { problem: after.problem }),
    ...(after.evidence === before.evidence.trim() ? {} : { evidence: after.evidence }),
    ...(after.routineId === before.routineId ? {} : { routineId: after.routineId }),
  }
  return Object.keys(changes).length === 0 ? undefined : changes
}

export type BacklogAnswerChoice = { option: string | null; text: string }

export const NO_ANSWER: BacklogAnswerChoice = { option: null, text: '' }

export const backlogAnswerOf = (args: {
  decision: BacklogDecision
  choice: BacklogAnswerChoice
}): { askedAt: string; option?: string; text?: string } | undefined => {
  const { decision, choice } = args
  const text = choice.text.trim()
  if (choice.option === null && text === '') return undefined
  return {
    askedAt: decision.askedAt,
    ...(choice.option === null ? {} : { option: choice.option }),
    ...(text === '' ? {} : { text }),
  }
}
