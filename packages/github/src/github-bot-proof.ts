import { normalizedPrRepo } from '@dltech/atlas-core'

import { EGithubCallSource } from './github-call-log'
import { githubFetch } from './github-fetch'

const GITHUB_API = 'https://api.github.com'
const REQUEST_TIMEOUT_MS = 15_000
const DENIED_STATUSES: readonly number[] = [401, 403, 404]

export type GithubPushProof = { id: number; fullName: string }

export const provePush = async (args: {
  repo: string
  token: string
}): Promise<GithubPushProof | null> => {
  const response = await githubFetch({
    source: EGithubCallSource.RepoAccess,
    url: `${GITHUB_API}/repos/${args.repo}`,
    init: {
      headers: {
        authorization: `Bearer ${args.token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  })
  if (DENIED_STATUSES.includes(response.status)) return null
  if (!response.ok)
    throw new Error(`github answered ${response.status} for GET /repos/${args.repo}`)
  const body = (await response.json()) as {
    id?: number
    full_name?: string
    permissions?: { push?: boolean }
  }
  if (body.permissions?.push !== true) return null
  if (body.id === undefined || body.full_name === undefined) {
    throw new Error(`github did not name the repository it answered with for ${args.repo}`)
  }
  return { id: body.id, fullName: normalizedPrRepo(body.full_name) }
}
