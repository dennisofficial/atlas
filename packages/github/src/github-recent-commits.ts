import type { EGithubCallSource } from './github-call-log'
import { githubFetch } from './github-fetch'
import {
  DETAIL_CAP,
  GITHUB_API,
  GITHUB_REQUEST_TIMEOUT_MS,
  GithubUserReadFailed,
  githubHeadersOf,
} from './github-user-http'

const RECENT_COMMIT_COUNT = 4
const RECENT_AUTHOR_COUNT = 4
const AVATAR_SIZE_PX = 64
const GRAPHQL_ERROR_STATUS = 502

export enum ECommitChecks {
  Passing = 'passing',
  Failing = 'failing',
  Pending = 'pending',
}

export type RecentCommitAuthor = {
  name: string
  avatarUrl: string | null
}

export type RecentCommit = {
  sha: string
  subject: string
  authors: RecentCommitAuthor[]
  committedAt: string
  verified: boolean
  checks: ECommitChecks | null
  url: string
}

export type RecentCommitsPage = {
  commits: RecentCommit[]
  url: string | null
}

interface RawGitActor {
  name: string | null
  user: { login: string; avatarUrl: string } | null
}

interface RawCommitNode {
  oid: string
  messageHeadline: string
  committedDate: string
  url: string
  signature: { isValid: boolean } | null
  statusCheckRollup: { state: string } | null
  authors: { nodes: RawGitActor[] }
}

interface RawRecentCommitsData {
  repository: {
    url: string
    defaultBranchRef: { name: string } | null
    object: { history: { nodes: RawCommitNode[] } } | null
  } | null
}

const RECENT_COMMITS_QUERY = `query RecentCommits($owner: String!, $repo: String!, $ref: String!) {
  repository(owner: $owner, name: $repo) {
    url
    defaultBranchRef { name }
    object(expression: $ref) {
      ... on Commit {
        history(first: ${RECENT_COMMIT_COUNT}) {
          nodes {
            oid
            messageHeadline
            committedDate
            url
            signature { isValid }
            statusCheckRollup { state }
            authors(first: ${RECENT_AUTHOR_COUNT}) { nodes { name user { login avatarUrl(size: ${AVATAR_SIZE_PX}) } } }
          }
        }
      }
    }
  }
}`

const CHECK_STATES: Record<string, ECommitChecks> = {
  success: ECommitChecks.Passing,
  failure: ECommitChecks.Failing,
  error: ECommitChecks.Failing,
  pending: ECommitChecks.Pending,
  expected: ECommitChecks.Pending,
}

export const commitChecksOf = (state: string | null | undefined): ECommitChecks | null =>
  state === null || state === undefined ? null : (CHECK_STATES[state.toLowerCase()] ?? null)

const authorOf = (actor: RawGitActor): RecentCommitAuthor | null => {
  if (actor.user !== null) return { name: actor.user.login, avatarUrl: actor.user.avatarUrl }
  if (actor.name === null || actor.name.length === 0) return null
  return { name: actor.name, avatarUrl: null }
}

const authorsOf = (node: RawCommitNode): RecentCommitAuthor[] =>
  node.authors.nodes.map(authorOf).filter((author): author is RecentCommitAuthor => author !== null)

const recentCommitOf = (node: RawCommitNode): RecentCommit => ({
  sha: node.oid,
  subject: node.messageHeadline,
  authors: authorsOf(node),
  committedAt: node.committedDate,
  verified: node.signature?.isValid ?? false,
  checks: commitChecksOf(node.statusCheckRollup?.state),
  url: node.url,
})

const recentCommitsOf = ({
  data,
  ref,
}: {
  data: RawRecentCommitsData
  ref: string | null
}): RecentCommitsPage => {
  const repository = data.repository
  if (repository === null) return { commits: [], url: null }
  const branch = ref ?? repository.defaultBranchRef?.name ?? null
  const url = `${repository.url}/commits${branch === null ? '' : `/${branch}`}`
  return {
    commits: (repository.object?.history.nodes ?? []).map(recentCommitOf),
    url,
  }
}

export async function readRecentCommits(args: {
  source: EGithubCallSource
  token: string
  owner: string
  repo: string
  ref: string | null
}): Promise<RecentCommitsPage> {
  const response = await githubFetch({
    source: args.source,
    url: `${GITHUB_API}/graphql`,
    init: {
      method: 'POST',
      headers: { ...githubHeadersOf({ token: args.token }), 'content-type': 'application/json' },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        query: RECENT_COMMITS_QUERY,
        variables: { owner: args.owner, repo: args.repo, ref: args.ref ?? 'HEAD' },
      }),
    },
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, DETAIL_CAP)
    throw new GithubUserReadFailed(
      `github answered ${response.status} reading recent commits: ${detail}`,
      response.status,
    )
  }
  const body = (await response.json()) as {
    data?: RawRecentCommitsData
    errors?: { message: string }[]
  }
  if (body.errors !== undefined && body.errors.length > 0) {
    const detail = body.errors
      .map((error) => error.message)
      .join('; ')
      .slice(0, DETAIL_CAP)
    throw new GithubUserReadFailed(
      `github graphql returned errors: ${detail}`,
      GRAPHQL_ERROR_STATUS,
    )
  }
  if (body.data === undefined) {
    throw new GithubUserReadFailed('github graphql returned no data', GRAPHQL_ERROR_STATUS)
  }
  return recentCommitsOf({ data: body.data, ref: args.ref })
}
