import { relativeTime } from '@dltech/atlas-client/settings'
import type { ProjectCommit, ProjectCommitChecks } from '@dltech/atlas-wire/web'

export const NO_COMMITS = 'No commits on this branch yet.'
export const COMMITS_FAILED = 'Recent commits could not be loaded.'
export const ALL_COMMITS_LABEL = 'All commits'
export const SHORT_SHA_LENGTH = 7

export const shortShaOf = (commit: ProjectCommit): string => commit.sha.slice(0, SHORT_SHA_LENGTH)

export const authorsLabelOf = (commit: ProjectCommit): string =>
  commit.authors.length === 0
    ? 'Unknown author'
    : commit.authors.map((author) => author.name).join(', ')

export const checksLabelOf = (checks: ProjectCommitChecks | null): string | null =>
  checks === null ? null : `checks ${checks}`

export const commitMetaOf = ({ commit, now }: { commit: ProjectCommit; now: number }): string => {
  const parts = [
    shortShaOf(commit),
    authorsLabelOf(commit),
    relativeTime({ from: commit.committedAt, now }),
  ]
  if (commit.verified) parts.push('verified')
  const checks = checksLabelOf(commit.checks)
  if (checks !== null) parts.push(checks)
  return parts.join(', ')
}

export const commitsStatusOf = ({
  loaded,
  failed,
  count,
}: {
  loaded: boolean
  failed: boolean
  count: number
}): string | null => {
  if (failed) return COMMITS_FAILED
  if (!loaded) return null
  return count === 0 ? NO_COMMITS : null
}
