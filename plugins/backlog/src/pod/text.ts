import { EBacklogState, pullRequestNameOf } from '@dltech/atlas-core'
import type { PodBacklogList, PodBacklogScope } from '@dltech/atlas-plugin-sdk'
import type {
  BacklogEntryView,
  BacklogItemSummary,
  BacklogItemView,
  BacklogReadOutput,
  BacklogSessionLink,
} from '@dltech/atlas-protocol'

export const HISTORY_SHOWN = 20

export const sessionText = (link: BacklogSessionLink): string =>
  link.title === null ? `session ${link.sessionId}` : `session "${link.title}" (${link.sessionId})`

const holderOf = (item: BacklogItemSummary): BacklogSessionLink | null =>
  item.sessionId === null ? null : { sessionId: item.sessionId, title: item.holderTitle }

const pullRequestText = (item: BacklogItemSummary): string | null =>
  item.pullRequest === null
    ? null
    : `${pullRequestNameOf(item.pullRequest)} (${item.pullRequest.state})`

const lineOf = (item: BacklogItemSummary): string => {
  const holder = holderOf(item)
  const pullRequest = pullRequestText(item)
  const basis = basisText(item)
  const dropped = item.state === EBacklogState.Dropped
  const asking = item.state === EBacklogState.NeedsDecision
  return [
    `#${item.number} [${item.state}] ${item.title}`,
    item.routineName === null ? null : `routine: ${item.routineName}`,
    holder === null ? null : `held by ${sessionText(holder)}`,
    item.area.length === 0 ? null : `area: ${item.area.join(', ')}`,
    pullRequest === null ? null : `PR ${pullRequest}`,
    asking && item.decision !== null ? `asks: ${item.decision.question}` : null,
    dropped && item.reason !== null ? `dropped: ${item.reason}` : null,
    basis === null ? null : `depends on: ${basis}`,
  ]
    .filter((part) => part !== null)
    .join(' | ')
}

const basisText = ({ basis }: BacklogItemSummary): string | null => {
  if (basis === null) return null
  const at = basis.commit === null ? '' : ` at ${basis.commit}`
  return `${basis.files.join(', ')}${at}`
}

const scopeText = (scope: PodBacklogScope | null): string => {
  if (scope === null) return 'this project'
  if (scope.routineId === null) return 'this project, items with no routine'
  return `routine "${scope.name ?? scope.routineId}" (${scope.routineId})`
}

export const listText = (args: { list: PodBacklogList; query: string | undefined }): string => {
  const { items, total, scope } = args.list
  const narrowed = scope === null ? '' : ' Pass routine "all" to see every item of the project.'
  if (items.length === 0) {
    const what = args.query === undefined ? 'No open item' : `No item matches "${args.query}"`
    return `${what} in the backlog of ${scopeText(scope)}.${narrowed}`
  }
  const count =
    total > items.length
      ? `${items.length} of ${total} items, narrow with query or states`
      : `${total} ${total === 1 ? 'item' : 'items'}`
  return [`Backlog of ${scopeText(scope)}: ${count}.${narrowed}`, ...items.map(lineOf)].join('\n')
}

const decisionText = (item: BacklogItemView): string | null => {
  const { decision } = item
  if (decision === null) return null
  const { answer } = decision
  const options = decision.options.map((option) =>
    option === decision.recommended ? `- ${option} (recommended)` : `- ${option}`,
  )
  const answered =
    answer === null
      ? 'No answer yet.'
      : `Answer (${answer.at}): ${[answer.option, answer.text].filter((part) => part !== null).join('\n')}`
  return [
    `Question (${decision.askedAt}): ${decision.question}`,
    ...options,
    `Why: ${decision.why}`,
    answered,
  ].join('\n')
}

const sessionsText = (item: BacklogItemView): string | null => {
  const named = [
    ['found by', item.sessions.found],
    ['asked by', item.sessions.asked],
    ['last worked by', item.sessions.worked],
  ] as const
  const lines = named.flatMap(([label, link]) =>
    link === null ? [] : [`- ${label} ${sessionText(link)}`],
  )
  return lines.length === 0 ? null : ['Sessions:', ...lines].join('\n')
}

const entryText = (entry: BacklogEntryView): string => {
  const who =
    entry.sessionId === null
      ? entry.actor
      : sessionText({ sessionId: entry.sessionId, title: entry.sessionTitle })
  const note = entry.note === null ? '' : `: ${entry.note}`
  return `- ${entry.at} ${entry.kind} by ${who}${note}`
}

const historyText = (entries: readonly BacklogEntryView[]): string | null => {
  if (entries.length === 0) return null
  const recent = entries.slice(-HISTORY_SHOWN)
  const older = entries.length - recent.length
  const heading = older === 0 ? 'History:' : `History (${older} older entries left out):`
  return [heading, ...recent.map(entryText)].join('\n')
}

export const readText = ({ item, entries }: BacklogReadOutput): string => {
  const holder = holderOf(item)
  const pullRequest = pullRequestText(item)
  const basis = basisText(item)
  const facts = [
    `#${item.number} ${item.title}`,
    `State: ${item.state}. Routine: ${
      item.routineId === null ? 'none' : `${item.routineName ?? ''} (${item.routineId})`.trim()
    }.`,
    holder === null ? null : `Held by ${sessionText(holder)} since ${item.claimedAt}.`,
    item.area.length === 0 ? null : `Area: ${item.area.join(', ')}`,
    pullRequest === null ? null : `Pull request: ${pullRequest}`,
    item.reason === null ? null : `Dropped because: ${item.reason}`,
    basis === null ? null : `The drop depends on: ${basis}`,
  ].filter((line) => line !== null)
  return [
    facts.join('\n'),
    `Problem:\n${item.problem === '' ? '(none)' : item.problem}`,
    `Evidence:\n${item.evidence === '' ? '(none)' : item.evidence}`,
    decisionText(item),
    sessionsText(item),
    historyText(entries),
    item.report === '' ? null : `Report:\n${item.report}`,
  ]
    .filter((block) => block !== null)
    .join('\n\n')
}
