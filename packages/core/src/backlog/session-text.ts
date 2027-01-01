import type { BacklogRefusal } from './change'
import { type BacklogItem, isAnsweredBacklogItem } from './item'
import { backlogRefusalText } from './refusal-text'

const joined = (parts: readonly string[]): string =>
  parts.filter((part) => part !== '').join('\n\n')

const exchangeOf = (item: BacklogItem): string => {
  const { decision } = item
  if (decision === null || decision.answer === null) return ''
  const { option, text } = decision.answer
  const answer = [option, text].filter((part) => part !== null).join('\n')
  return `Question: ${decision.question}\nMy answer: ${answer}`
}

const reportLineOf = (item: BacklogItem): string =>
  item.report === '' ? '' : 'The item has a report. Read the item to see it.'

const standingOf = (args: { item: BacklogItem; refusal: BacklogRefusal | undefined }): string => {
  const { item, refusal } = args
  if (refusal === undefined) return 'This session holds the item.'
  const reason = backlogRefusalText({ refusal, item, holderTitle: null })
  return `This session does not hold the item: ${reason}. Claim it before you work on it.`
}

export const backlogStartText = (args: {
  item: BacklogItem
  note?: string | undefined
  refusal?: BacklogRefusal | undefined
}): string => {
  const { item, note = '', refusal } = args
  return joined([
    `Work on backlog item #${item.number}: ${item.title}`,
    item.problem,
    item.evidence === '' ? '' : `Evidence:\n${item.evidence}`,
    reportLineOf(item),
    exchangeOf(item),
    note,
    standingOf({ item, refusal }),
  ])
}

export const backlogTalkText = (args: { item: BacklogItem; note: string }): string => {
  const { item, note } = args
  return joined([
    note,
    `This is about backlog item #${item.number}: ${item.title}`,
    item.problem,
    item.evidence === '' ? '' : `Evidence:\n${item.evidence}`,
    reportLineOf(item),
    isAnsweredBacklogItem(item) || item.decision === null
      ? exchangeOf(item)
      : `Open question: ${item.decision.question}`,
    'This session does not hold the item. Claim it before you work on it.',
  ])
}

export const backlogAnswerText = (args: {
  item: BacklogItem
  refusal?: BacklogRefusal | undefined
}): string => {
  const { item, refusal } = args
  return joined([
    `Backlog item #${item.number}: ${item.title}`,
    exchangeOf(item),
    standingOf({ item, refusal }),
  ])
}
