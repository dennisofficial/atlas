import { normalizedPrRepo } from '@dltech/atlas-core'

import type { GithubAppClient, GithubAppPermissions, GithubAppToken } from './github-app-client'
import { EGithubCallSource } from './github-call-log'
import { githubFetch } from './github-fetch'

const GITHUB_API = 'https://api.github.com'
const REQUEST_TIMEOUT_MS = 15_000
const MINIMUM_LIFETIME_MS = 30 * 60 * 1_000
const REQUIRED_PERMISSIONS = ['contents', 'pull_requests'] as const
const DENIED_STATUSES: readonly number[] = [401, 403, 404]

export type GithubBotAccess = ({ ok: true } & GithubAppToken) | { ok: false; reason: string }

export type GithubBotIdentity = { name: string; email: string }

export type GithubBotAsk = {
  userId: string
  userToken: () => Promise<string | null>
  repos: readonly string[]
}

const refused = (args: { repo: string; why: string }): GithubBotAccess => ({
  ok: false,
  reason: `The Atlas bot cannot publish to ${args.repo}: ${args.why}`,
})

const missingPermissionOf = (permissions: GithubAppPermissions): string | undefined =>
  REQUIRED_PERMISSIONS.find((name) => permissions[name] !== 'write')

const ownerOf = (repo: string): string => repo.split('/')[0] ?? ''
const nameOf = (repo: string): string => repo.split('/')[1] ?? ''

const userCanPush = async (args: { repo: string; token: string }): Promise<boolean> => {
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
  if (DENIED_STATUSES.includes(response.status)) return false
  if (!response.ok)
    throw new Error(`github answered ${response.status} for GET /repos/${args.repo}`)
  const body = (await response.json()) as { permissions?: { push?: boolean } }
  return body.permissions?.push === true
}

export class GithubBot {
  private readonly held = new Map<string, Extract<GithubBotAccess, { ok: true }>>()
  private readonly minting = new Map<string, Promise<GithubBotAccess>>()
  private named: Promise<GithubBotIdentity> | undefined

  constructor(private readonly client: GithubAppClient) {}

  async access(ask: GithubBotAsk): Promise<GithubBotAccess> {
    const repos = [...new Set(ask.repos.map(normalizedPrRepo))]
    const key = [ask.userId, ...repos].join('\n')
    const held = this.held.get(key)
    if (held !== undefined && held.expiresAt - Date.now() > MINIMUM_LIFETIME_MS) return held

    const pending = this.minting.get(key)
    if (pending !== undefined) return pending
    const minted = this.mint({ ...ask, repos })
    this.minting.set(key, minted)
    try {
      const access = await minted
      if (access.ok) this.held.set(key, access)
      if (!access.ok) this.held.delete(key)
      return access
    } finally {
      this.minting.delete(key)
    }
  }

  identity(args: { token: string }): Promise<GithubBotIdentity> {
    this.named ??= this.readIdentity(args).catch((failure: unknown) => {
      this.named = undefined
      throw failure
    })
    return this.named
  }

  private async readIdentity(args: { token: string }): Promise<GithubBotIdentity> {
    const name = `${await this.client.slug()}[bot]`
    const id = await this.client.userId({ login: name, token: args.token })
    return { name, email: `${id}+${name}@users.noreply.github.com` }
  }

  private async mint(ask: GithubBotAsk): Promise<GithubBotAccess> {
    const [primary, ...others] = ask.repos
    if (primary === undefined) {
      return { ok: false, reason: 'The Atlas bot cannot publish: this session has no repository.' }
    }
    if (!this.client.isConfigured()) {
      return refused({
        repo: primary,
        why: 'the Atlas GitHub App is not configured on this server.',
      })
    }
    const userToken = await ask.userToken()
    if (userToken === null) {
      return refused({
        repo: primary,
        why: `your Atlas Cloud account has no GitHub connection. Connect GitHub, so Atlas can confirm that you have push access to ${primary}.`,
      })
    }
    if (!(await userCanPush({ repo: primary, token: userToken }))) {
      return refused({
        repo: primary,
        why: `your GitHub account has no push access to ${primary}, and the Atlas bot only publishes where you can push yourself.`,
      })
    }
    const installation = await this.client.repoInstallation({ repo: primary })
    if (installation === null) {
      return refused({
        repo: primary,
        why: `the Atlas GitHub App is not installed on ${primary}. Install it there with the contents: write and pull_requests: write permissions.`,
      })
    }
    const missing = missingPermissionOf(installation.permissions)
    if (missing !== undefined) {
      return refused({
        repo: primary,
        why: `the Atlas GitHub App installation on ${primary} lacks the ${missing}: write permission.`,
      })
    }
    const alongside = await this.sharingInstallation({
      primary,
      repos: others,
      installationId: installation.installationId,
      userToken,
    })
    const token = await this.client.mintInstallationToken({
      installationId: installation.installationId,
      repositories: [primary, ...alongside].map(nameOf),
    })
    return { ok: true, ...token }
  }

  private async sharingInstallation(args: {
    primary: string
    repos: readonly string[]
    installationId: bigint
    userToken: string
  }): Promise<string[]> {
    const shared: string[] = []
    for (const repo of args.repos) {
      if (ownerOf(repo) !== ownerOf(args.primary)) continue
      if (!(await userCanPush({ repo, token: args.userToken }))) continue
      const installation = await this.client.repoInstallation({ repo })
      if (installation?.installationId !== args.installationId) continue
      shared.push(repo)
    }
    return shared
  }
}
