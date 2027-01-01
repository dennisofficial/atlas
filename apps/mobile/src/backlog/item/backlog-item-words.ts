import {
  backlogEntryLineOf,
  EBacklogSessionRole,
  sessionToOpenOf,
} from '@dltech/atlas-client/backlog'
import type { BacklogEntryView, BacklogItemView, BacklogUpdateInput } from '@dltech/atlas-protocol'
import { EBacklogState } from '@dltech/atlas-core'

import type { BacklogItemKey } from '../backlog-api'

export const TALK_IN_SESSION_LABEL = 'Talk in its session'
export const TALK_LABEL = 'Talk about it'

const ROLE_WORD: Record<EBacklogSessionRole, string> = {
  [EBacklogSessionRole.Worked]: 'Worked on it',
  [EBacklogSessionRole.Asked]: 'Asked the question',
  [EBacklogSessionRole.Found]: 'Found it',
}

export const sessionRolesLineOf = (roles: readonly EBacklogSessionRole[]): string =>
  roles.map((role) => ROLE_WORD[role]).join(' · ')

export const talkLabelOf = (item: Pick<BacklogItemView, 'sessions' | 'decision'>): string =>
  sessionToOpenOf(item) === undefined ? TALK_LABEL : TALK_IN_SESSION_LABEL

export const holderLineOf = (item: Pick<BacklogItemView, 'sessionId' | 'holderTitle'>): string => {
  if (item.sessionId === null) return 'No session'
  return item.holderTitle ?? 'Untitled session'
}

export const basisLineOf = ({ basis }: Partial<Pick<BacklogItemView, 'basis'>>): string | null => {
  if (!basis) return null
  const commit = basis.commit === null ? [] : [`at ${basis.commit.slice(0, 9)}`]
  return [...basis.files, ...commit].join('\n')
}

export const historyRowsOf = (
  entries: readonly BacklogEntryView[],
): readonly { key: string; actor: string; text: string; at: string }[] =>
  entries
    .map((entry, index) => {
      const { actor, action, note } = backlogEntryLineOf(entry)
      return {
        key: `${index}-${entry.at}`,
        actor,
        text: [action, note].filter((part) => part !== null && part !== '').join(' '),
        at: entry.at,
      }
    })
    .reverse()

export const dropInputOf = ({
  key,
  reason,
}: {
  key: BacklogItemKey
  reason: string
}): BacklogUpdateInput | undefined => {
  const trimmed = reason.trim()
  if (trimmed === '') return undefined
  return { ...key, to: { state: EBacklogState.Dropped, reason: trimmed } }
}

export const reopenInputOf = (key: BacklogItemKey): BacklogUpdateInput => ({
  ...key,
  to: { state: EBacklogState.Found },
})
