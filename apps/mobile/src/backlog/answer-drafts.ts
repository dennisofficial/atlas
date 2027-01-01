import { type BacklogAnswerChoice, NO_ANSWER } from '@dltech/atlas-client/backlog'

const drafts = new Map<string, BacklogAnswerChoice>()

export const answerDraftOf = (key: string): BacklogAnswerChoice => drafts.get(key) ?? NO_ANSWER

export const keepAnswerDraft = (args: { key: string; choice: BacklogAnswerChoice }): void => {
  drafts.set(args.key, args.choice)
}

export const clearAnswerDraft = (key: string): void => {
  drafts.delete(key)
}
