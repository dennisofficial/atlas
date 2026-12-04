import { oneLine } from '@dltech/atlas-core'
import { sessionModelChoiceOf, type SessionSummary } from '@dltech/atlas-protocol'

import type { ControlDigestView, ControlSessionDigest } from './port'
import { digestPowerOf } from './session-digest-view'

export const NAMING_WINDOW_MS = 60_000
export const FALLBACK_TITLE_CHARS = 40

export const fallbackTitleOf = (text: string): string | null => {
  const flat = oneLine(text)
  if (flat.length === 0) return null
  if (flat.length <= FALLBACK_TITLE_CHARS) return flat
  const cut = flat.slice(0, FALLBACK_TITLE_CHARS)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

const namingOf = (args: { digest: ControlSessionDigest; now: number }): boolean => {
  const { digest } = args
  if (digest.title !== null || digest.firstMessageAt === null) return false
  return args.now - Date.parse(digest.firstMessageAt) < NAMING_WINDOW_MS
}

const rowViewOf = (view: ControlDigestView): Partial<SessionSummary> => ({
  status: {
    state: view.status.state,
    ...(view.status.reason === undefined ? {} : { reason: view.status.reason }),
    ...(view.status.since === undefined ? {} : { since: view.status.since }),
  },
  primaryBranch: view.primaryBranch,
  pullRequest: view.pullRequest,
  ...(view.sandbox === null ? {} : { sandbox: view.sandbox }),
})

export const sessionSummaryOf = (args: {
  digest: ControlSessionDigest
  now: number
}): SessionSummary => {
  const { digest } = args
  const naming = namingOf(args)
  const view = digest.view
  const fallback = naming ? null : fallbackTitleOf(digest.firstMessageText ?? '')
  const power = digest.sandboxStatus === null ? undefined : digestPowerOf(digest)
  return {
    sessionId: digest.sessionId,
    projectId: digest.projectId,
    title: digest.title ?? fallback,
    naming,
    mainThreadId: digest.mainThreadId,
    createdAt: digest.createdAt,
    updatedAt: digest.lastEventAt ?? digest.createdAt,
    archivedAt: digest.archivedAt,
    lastAssistantSeq: digest.lastAssistantSeq,
    lastTurn: digest.lastTurn,
    headSeq: digest.headSeq,
    readSeq: digest.readSeq,
    spawnedBy: digest.spawnedBySessionId,
    nested: digest.nested,
    routineId: digest.routineId ?? null,
    model: sessionModelChoiceOf(digest),
    ...(view === null || view === undefined ? {} : rowViewOf(view)),
    ...(power === undefined ? {} : { power }),
  }
}
