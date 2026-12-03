import { peerFamilyOf } from '@dltech/atlas-core'
import { type PullRequestEntry, rowPullRequestEntryOf } from '@dltech/atlas-session-details'

import { EWorkKind, type ISessionEntry } from './session-groups'

export type TTeammateRow = {
  entry: ISessionEntry
  meta: string | undefined
  pullRequest: PullRequestEntry | undefined
}

const NO_PULL_REQUESTS = 'no pull requests'

const sentenceOf = (parts: readonly string[]): string | undefined => {
  const text = parts.join(', ')
  return text.length === 0 ? undefined : `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

export const teammateRowsOf = (session: ISessionEntry): TTeammateRow[] =>
  peerFamilyOf({ root: session, childrenOf: (entry) => entry.children }).map(
    ({ member, parent }) => {
      const pullRequest =
        member.work.kind === EWorkKind.PullRequest
          ? rowPullRequestEntryOf(member.work.pullRequest)
          : undefined
      const parts = [
        parent.id === session.id ? undefined : `Teammate of ${parent.title}`,
        pullRequest === undefined ? NO_PULL_REQUESTS : undefined,
      ].filter((part) => part !== undefined)
      return {
        entry: member,
        meta: sentenceOf(parts),
        pullRequest,
      }
    },
  )
