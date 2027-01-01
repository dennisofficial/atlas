import { normalizedPrRepo } from '@dltech/atlas-core'

import { EGithubCallSource } from './github-call-log'
import { githubFetch } from './github-fetch'
import { rateLimitOfResponse } from './github-rate-limit'
import { credentialFingerprint } from './github-request-budget'

const GITHUB_API = 'https://api.github.com'
const REQUEST_TIMEOUT_MS = 15_000
const PROOF_LIFETIME_MS = 5 * 60 * 1_000
const DENIED_STATUSES: readonly number[] = [401, 403, 404]

export type GithubPushProof = { id: number; fullName: string }

export type GithubPushAnswer = { ok: true; proof: GithubPushProof } | { ok: false; status: number }

const provePush = async (args: { repo: string; token: string }): Promise<GithubPushAnswer> => {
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
  const limited = (await rateLimitOfResponse(response)) !== null
  if (!limited && DENIED_STATUSES.includes(response.status)) {
    return { ok: false, status: response.status }
  }
  if (!response.ok)
    throw new Error(`github answered ${response.status} for GET /repos/${args.repo}`)
  const body = (await response.json()) as {
    id?: number
    full_name?: string
    permissions?: { push?: boolean }
  }
  if (body.permissions?.push !== true) return { ok: false, status: response.status }
  if (body.id === undefined || body.full_name === undefined) {
    throw new Error(`github did not name the repository it answered with for ${args.repo}`)
  }
  return { ok: true, proof: { id: body.id, fullName: normalizedPrRepo(body.full_name) } }
}

export class GithubPushProofs {
  private readonly held = new Map<string, { answer: GithubPushAnswer; provenAt: number }>()
  private readonly pending = new Map<string, Promise<GithubPushAnswer>>()

  async prove(args: {
    userId: string
    repo: string
    token: string
    fresh?: boolean | undefined
    keepDenial?: boolean | undefined
  }): Promise<GithubPushAnswer> {
    const key = [args.userId, credentialFingerprint(args.token), args.repo].join('\n')
    const held = this.held.get(key)
    const current = held !== undefined && Date.now() - held.provenAt < PROOF_LIFETIME_MS
    if (current && args.fresh !== true) return held.answer

    const pending = this.pending.get(key)
    if (pending !== undefined) return pending
    const proving = provePush({ repo: args.repo, token: args.token })
    this.pending.set(key, proving)
    try {
      const answer = await proving
      this.forgetLapsed()
      if (answer.ok || args.keepDenial === true) {
        this.held.set(key, { answer, provenAt: Date.now() })
      } else {
        this.held.delete(key)
      }
      return answer
    } finally {
      this.pending.delete(key)
    }
  }

  private forgetLapsed(): void {
    for (const [key, held] of this.held) {
      if (Date.now() - held.provenAt >= PROOF_LIFETIME_MS) this.held.delete(key)
    }
  }
}
