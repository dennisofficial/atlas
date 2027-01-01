import { type BacklogItem, isAnsweredBacklogItem } from './item'

const answerTextOf = (item: BacklogItem): string => {
  const { decision } = item
  if (decision === null || decision.answer === null) return ''
  const { option, text } = decision.answer
  return [option, text].filter((part) => part !== null).join('\n')
}

export const backlogStartText = (args: {
  item: BacklogItem
  note?: string | undefined
}): string => {
  const { item, note } = args
  const parts = [
    `Work on backlog item #${item.number}: ${item.title}`,
    item.problem,
    ...(item.evidence === '' ? [] : [`Evidence:\n${item.evidence}`]),
    ...(isAnsweredBacklogItem(item)
      ? [`Question: ${item.decision?.question ?? ''}\nMy answer: ${answerTextOf(item)}`]
      : []),
    ...(note === undefined ? [] : [note]),
    'This session holds the item.',
  ]
  return parts.filter((part) => part !== '').join('\n\n')
}
