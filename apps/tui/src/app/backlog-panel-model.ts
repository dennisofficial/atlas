import {
  BACKLOG_STATE_WORD,
  backlogAnswerLineOf,
  backlogEntryLineOf,
  backlogMetaOf,
  backlogSessionsOf,
  EBacklogGroup,
  EBacklogSessionRole,
} from '@dltech/atlas-client/backlog'
import { relativeTimeOf } from '@dltech/atlas-client/settings'
import { clipCodePoints, EBacklogState } from '@dltech/atlas-core'
import type { BacklogEntryView, BacklogItemSummary, BacklogItemView } from '@dltech/atlas-protocol'

import type { Hint } from '../ui/hint-layout'

export enum EBacklogTone {
  Body = 'body',
  Meta = 'meta',
  Warn = 'warn',
}

export type BacklogLine = { text: string; tone: EBacklogTone }

export type BacklogBlock = { heading: string; lines: readonly BacklogLine[] }

const RECENT_ENTRIES = 8

const NOTE_LIMIT = 240

const HOLDER_LIMIT = 24

const ROLE_WORD: Record<EBacklogSessionRole, string> = {
  [EBacklogSessionRole.Worked]: 'worked on it',
  [EBacklogSessionRole.Asked]: 'asked',
  [EBacklogSessionRole.Found]: 'found it',
}

export const BACKLOG_GROUP_WORD: Record<EBacklogGroup, string> = {
  [EBacklogGroup.Decisions]: 'needs a decision',
  [EBacklogGroup.Open]: 'open',
  [EBacklogGroup.Closed]: 'closed',
}

export const BACKLOG_NO_PROJECT = 'This session has no project, so it has no backlog.'

export const BACKLOG_EMPTY =
  'Nothing on the backlog yet. Agents add items as they find work, and you can add one in the web, Mac or iPhone app.'

export const BACKLOG_ANSWER_ELSEWHERE = 'Answer it in the web, Mac or iPhone app.'

export const BACKLOG_LIST_HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'read' },
  { key: 'esc', label: 'close' },
]

export const BACKLOG_ITEM_HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'scroll' },
  { key: 'esc', label: 'back' },
]

export const BACKLOG_NOTICE_HINTS: readonly Hint[] = [{ key: 'esc', label: 'close' }]

export const BACKLOG_RETRY_HINT: Hint = { key: 'r', label: 'retry' }

const holderOf = (item: BacklogItemSummary): readonly string[] =>
  item.sessionId === null
    ? []
    : [`held by ${clipCodePoints({ text: item.holderTitle ?? 'a session', limit: HOLDER_LIMIT })}`]

export const backlogRowFactsOf = (item: BacklogItemSummary): readonly string[] => [
  ...holderOf(item),
  ...backlogMetaOf({ ...item, routineName: null }),
]

const body = (text: string): BacklogLine => ({ text, tone: EBacklogTone.Body })

const meta = (text: string): BacklogLine => ({ text, tone: EBacklogTone.Meta })

const decisionBlocksOf = (item: BacklogItemView): readonly BacklogBlock[] => {
  const { decision } = item
  if (decision === null) return []

  const answer = backlogAnswerLineOf(decision)
  if (answer !== null) {
    return [{ heading: 'last answer', lines: [meta(decision.question), body(answer)] }]
  }
  if (item.state !== EBacklogState.NeedsDecision) return []

  return [
    {
      heading: 'question',
      lines: [
        body(decision.question),
        meta(decision.why),
        ...decision.options.map((option) =>
          body(option === decision.recommended ? `· ${option}  (recommended)` : `· ${option}`),
        ),
        { text: BACKLOG_ANSWER_ELSEWHERE, tone: EBacklogTone.Warn },
      ],
    },
  ]
}

const historyLineOf = (args: { entry: BacklogEntryView; now: number }): BacklogLine => {
  const line = backlogEntryLineOf(args.entry)
  const note =
    line.note === null ? '' : ` ${clipCodePoints({ text: line.note, limit: NOTE_LIMIT })}`
  const age = relativeTimeOf({ iso: args.entry.at, now: args.now })
  return body(`${line.actor} ${line.action}${note} · ${age}`)
}

export const backlogBlocksOf = (args: {
  item: BacklogItemView
  entries: readonly BacklogEntryView[]
  now: number
}): readonly BacklogBlock[] => {
  const { item } = args
  const sessions = backlogSessionsOf(item)
  const facts = [
    BACKLOG_STATE_WORD[item.state],
    ...holderOf(item),
    ...backlogMetaOf({ ...item, reason: null }),
  ]
  const dropped = item.state === EBacklogState.Dropped ? item.reason : null

  const blocks: readonly BacklogBlock[] = [
    { heading: '', lines: [body(item.title), meta(facts.join(' · '))] },
    { heading: 'why it was dropped', lines: dropped === null ? [] : [body(dropped)] },
    { heading: 'what is wrong', lines: item.problem === '' ? [] : [body(item.problem)] },
    { heading: 'evidence', lines: item.evidence === '' ? [] : [body(item.evidence)] },
    ...decisionBlocksOf(item),
    {
      heading: 'sessions',
      lines: sessions.map((session) =>
        body(`${session.title} · ${session.roles.map((role) => ROLE_WORD[role]).join(', ')}`),
      ),
    },
    {
      heading: 'recent history',
      lines: args.entries
        .slice(-RECENT_ENTRIES)
        .toReversed()
        .map((entry) => historyLineOf({ entry, now: args.now })),
    },
  ]

  return blocks.filter((block) => block.lines.length > 0)
}
