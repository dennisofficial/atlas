import { type BacklogChange, EBacklogChange, EBacklogRefusal } from './change'
import { type BacklogActor, backlogEntryOf, EBacklogActor, EBacklogEntryKind } from './entry'
import { type BacklogItem, EBacklogState, hasOpenPullRequest, isClosedBacklogState } from './item'
import { changed, isHeldByAnother, refused, unchanged, withoutHolder } from './step-outcomes'
import type { BacklogStep } from './step-result'

type StepArgs<T extends EBacklogChange> = {
  item: BacklogItem
  change: Extract<BacklogChange, { type: T }>
  by: BacklogActor
  at: string
}

const ANSWERABLE: readonly EBacklogState[] = [EBacklogState.NeedsDecision, EBacklogState.Found]

export const stepAsk = ({ item, change, by, at }: StepArgs<EBacklogChange.Ask>): BacklogStep => {
  const { question, options, recommended, why } = change.question
  if (isHeldByAnother({ item, by })) return refused(EBacklogRefusal.Held)
  if (isClosedBacklogState(item.state)) return refused(EBacklogRefusal.Closed)
  if (!options.includes(recommended)) return refused(EBacklogRefusal.UnknownOption)
  const askedBy = by.kind === EBacklogActor.Session ? by.sessionId : null
  return changed({
    item: {
      ...withoutHolder(item),
      state: EBacklogState.NeedsDecision,
      decision: {
        question,
        options: [...options],
        recommended,
        why,
        askedAt: at,
        askedBy,
        answer: null,
      },
    },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Asked, by, note: question, at })],
  })
}

export const stepAnswer = ({
  item,
  change,
  by,
  at,
}: StepArgs<EBacklogChange.Answer>): BacklogStep => {
  const { decision } = item
  const option = change.option ?? null
  const text = change.text ?? null
  const given = decision?.answer ?? null
  if (given !== null) {
    const isSame = given.option === option && given.text === text
    return isSame ? unchanged(item) : refused(EBacklogRefusal.NotAsked)
  }
  if (item.sessionId !== null) return refused(EBacklogRefusal.Held)
  if (isClosedBacklogState(item.state)) return refused(EBacklogRefusal.Closed)
  if (decision === null || !ANSWERABLE.includes(item.state))
    return refused(EBacklogRefusal.NotAsked)
  if (option === null && text === null) return refused(EBacklogRefusal.EmptyAnswer)
  if (option !== null && !decision.options.includes(option)) {
    return refused(EBacklogRefusal.UnknownOption)
  }
  const note = [option, text].filter((part) => part !== null).join('\n\n')
  return changed({
    item: {
      ...item,
      state: hasOpenPullRequest(item) ? EBacklogState.InReview : EBacklogState.Found,
      decision: { ...decision, answer: { option, text, at } },
    },
    at,
    entries: [backlogEntryOf({ kind: EBacklogEntryKind.Answered, by, note, at })],
  })
}
