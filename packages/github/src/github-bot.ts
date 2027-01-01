import { normalizedPrRepo } from '@dltech/atlas-core'

import type { GithubAppClient, GithubAppToken } from './github-app-client'
import { missingPublishingPermissionOf, publishingPermissionsOf } from './github-bot-permissions'
import { provePush, type GithubPushProof } from './github-bot-proof'

const MINIMUM_LIFETIME_MS = 30 * 60 * 1_000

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

const ownerOf = (repo: string): string => repo.split('/')[0] ?? ''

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
    const proven = await provePush({ repo: primary, token: userToken })
    if (proven === null) {
      return refused({
        repo: primary,
        why: `your GitHub account has no push access to ${primary}, and the Atlas bot only publishes where you can push yourself.`,
      })
    }
    const installation = await this.client.repoInstallation({ repo: proven.fullName })
    if (installation === null) {
      return refused({
        repo: primary,
        why: `the Atlas GitHub App is not installed on ${primary}. Install it there with the contents: write and pull_requests: write permissions.`,
      })
    }
    const missing = missingPublishingPermissionOf(installation.permissions)
    if (missing !== undefined) {
      return refused({
        repo: primary,
        why: `the Atlas GitHub App installation on ${primary} lacks the ${missing}: write permission.`,
      })
    }
    const alongside = await this.sharingInstallation({
      owners: [ownerOf(primary), ownerOf(proven.fullName)],
      repos: others,
      installationId: installation.installationId,
      userToken,
    })
    const token = await this.client.mintInstallationToken({
      installationId: installation.installationId,
      repositoryIds: [...new Set([proven, ...alongside].map((proof) => proof.id))],
      permissions: publishingPermissionsOf(installation.permissions),
    })
    return { ok: true, ...token }
  }

  private async sharingInstallation(args: {
    owners: readonly string[]
    repos: readonly string[]
    installationId: bigint
    userToken: string
  }): Promise<GithubPushProof[]> {
    const shared: GithubPushProof[] = []
    for (const repo of args.repos) {
      if (!args.owners.includes(ownerOf(repo))) continue
      const proven = await provePush({ repo, token: args.userToken })
      if (proven === null) continue
      const installation = await this.client.repoInstallation({ repo: proven.fullName })
      if (installation?.installationId !== args.installationId) continue
      shared.push(proven)
    }
    return shared
  }
}
