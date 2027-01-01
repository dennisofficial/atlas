import { type BacklogRefusal, EBacklogRefusal } from './change'
import { type BacklogItem, pullRequestNameOf } from './item'

const nameOf = (args: { item: BacklogItem; holderTitle: string | null }): string => {
  const { item, holderTitle } = args
  if (item.sessionId === null) {
    return item.pullRequest === null
      ? 'no session'
      : `the open pull request ${pullRequestNameOf(item.pullRequest)}`
  }
  return holderTitle === null
    ? `session ${item.sessionId}`
    : `session "${holderTitle}" (${item.sessionId})`
}

const closedTextOf = (item: BacklogItem): string => {
  const reason = item.reason === null ? '' : ` (${item.reason})`
  return `#${item.number} is ${item.state}${reason}. Reopen it first`
}

export const refusalHolderOf = (args: {
  refusal: BacklogRefusal
  item: BacklogItem
}): string | null =>
  args.refusal.kind === EBacklogRefusal.Overlap ? args.refusal.other.sessionId : args.item.sessionId

export const backlogRefusalText = (args: {
  refusal: BacklogRefusal
  item: BacklogItem
  holderTitle: string | null
}): string => {
  const { item, refusal, holderTitle } = args
  switch (refusal.kind) {
    case EBacklogRefusal.Held:
      return `#${item.number} is held by ${nameOf({ item, holderTitle })} since ${item.claimedAt}`
    case EBacklogRefusal.Overlap:
      return `${refusal.path} overlaps with #${refusal.other.number} "${refusal.other.title}" (${refusal.other.area.join(', ')}), held by ${nameOf({ item: refusal.other, holderTitle })}`
    case EBacklogRefusal.OverLimit:
      return `this project allows ${refusal.limit} items in progress or in review at a time, and the limit is reached`
    case EBacklogRefusal.Undecided:
      return `#${item.number} waits for a decision: ${item.decision?.question ?? 'no question recorded'}`
    case EBacklogRefusal.Closed:
      return closedTextOf(item)
    case EBacklogRefusal.NotHeld:
      return `no session holds #${item.number}`
    case EBacklogRefusal.NotClosed:
      return `#${item.number} is ${item.state}, so it is open already`
    case EBacklogRefusal.NotAsked:
      return `#${item.number} has no open question`
    case EBacklogRefusal.UnknownOption:
      return 'the chosen option is not one of the options of the question'
    case EBacklogRefusal.EmptyAnswer:
      return 'an answer needs an option or a text'
  }
}
