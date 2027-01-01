import { normalizedPrRepo } from '@dltech/atlas-core'

import {
  GithubAppRequestError,
  type GithubAppClient,
  type GithubAppToken,
} from './github-app-client'
import { missingPublishingPermissionOf, publishingPermissionsOf } from './github-bot-permissions'
import { GithubPushProofs, type GithubPushProof } from './github-bot-proof'
import { credentialFingerprint } from './github-request-budget'

const MINIMUM_LIFETIME_MS = 30 * 60 * 1_000
const REFUSAL_STATUSES: readonly number[] = [401, 403, 404, 422]
const UNAUTHORIZED = 401

export type GithubBotAccess = ({ ok: true } & GithubAppToken) | { ok: false; reason: string }

export type GithubBotIdentity = { name: string; email: string }

export type GithubBotAsk = {
  userId: string
  userToken: () => Promise<string | null>
  repos: readonly string[]
  fresh?: boolean | undefined
}

type MintAsk = {
  primary: string
  proven: GithubPushProof
  alongside: readonly GithubPushProof[]
}

const refused = (args: { repo: string; why: string }): GithubBotAccess => ({
  ok: false,
  reason: `The Atlas bot cannot publish to ${args.repo}: ${args.why}`,
})

const ownerOf = (repo: string): string => repo.split('/')[0] ?? ''

const deniedWhy = (args: { repo: string; status: number }): string =>
  args.status === UNAUTHORIZED
    ? 'GitHub rejected your GitHub connection (401). Reconnect GitHub in Atlas Cloud.'
    : `your GitHub account has no push access to ${args.repo}, and the Atlas bot only publishes where you can push yourself.`

export class GithubBot {
  private readonly proofs = new GithubPushProofs()
  private readonly held = new Map<string, Extract<GithubBotAccess, { ok: true }>>()
  private readonly minting = new Map<string, Promise<GithubBotAccess>>()
  private named: Promise<GithubBotIdentity> | undefined

  constructor(private readonly client: GithubAppClient) {}

  async access(ask: GithubBotAsk): Promise<GithubBotAccess> {
    const [primary, ...others] = [...new Set(ask.repos.map(normalizedPrRepo))]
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
    const answer = await this.proofs.prove({
      userId: ask.userId,
      repo: primary,
      token: userToken,
      fresh: ask.fresh,
    })
    if (!answer.ok) {
      return refused({ repo: primary, why: deniedWhy({ repo: primary, status: answer.status }) })
    }
    const alongside = await this.provenAlongside({
      userId: ask.userId,
      userToken,
      fresh: ask.fresh,
      owners: [ownerOf(primary), ownerOf(answer.proof.fullName)],
      repos: others,
    })
    const ids = [answer.proof, ...alongside].map((proof) => proof.id).sort()
    const key = [ask.userId, credentialFingerprint(userToken), ...ids].join('\n')
    return this.tokenFor({ key, primary, proven: answer.proof, alongside })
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

  private async provenAlongside(args: {
    userId: string
    userToken: string
    fresh: boolean | undefined
    owners: readonly string[]
    repos: readonly string[]
  }): Promise<GithubPushProof[]> {
    const proven: GithubPushProof[] = []
    for (const repo of args.repos) {
      if (!args.owners.includes(ownerOf(repo))) continue
      const answer = await this.proofs.prove({
        userId: args.userId,
        repo,
        token: args.userToken,
        fresh: args.fresh,
        keepDenial: true,
      })
      if (answer.ok) proven.push(answer.proof)
    }
    return proven
  }

  private async tokenFor(ask: MintAsk & { key: string }): Promise<GithubBotAccess> {
    const held = this.held.get(ask.key)
    if (held !== undefined && held.expiresAt - Date.now() > MINIMUM_LIFETIME_MS) return held

    const pending = this.minting.get(ask.key)
    if (pending !== undefined) return pending
    const minted = this.mint(ask)
    this.minting.set(ask.key, minted)
    try {
      const access = await minted
      this.forgetExpired()
      if (access.ok) this.held.set(ask.key, access)
      if (!access.ok) this.held.delete(ask.key)
      return access
    } finally {
      this.minting.delete(ask.key)
    }
  }

  private async mint(ask: MintAsk): Promise<GithubBotAccess> {
    const { primary } = ask
    try {
      const installation = await this.client.repoInstallation({ repo: ask.proven.fullName })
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
      const shared = await this.sharingInstallation({
        proofs: ask.alongside,
        installationId: installation.installationId,
      })
      const token = await this.client.mintInstallationToken({
        installationId: installation.installationId,
        repositoryIds: [...new Set([ask.proven, ...shared].map((proof) => proof.id))],
        permissions: publishingPermissionsOf(installation.permissions),
      })
      return { ok: true, ...token }
    } catch (failure) {
      if (!(failure instanceof GithubAppRequestError) || failure.rateLimited) throw failure
      if (!REFUSAL_STATUSES.includes(failure.status)) throw failure
      return refused({
        repo: primary,
        why: `GitHub answered ${failure.status} when Atlas asked for the bot token.`,
      })
    }
  }

  private async sharingInstallation(args: {
    proofs: readonly GithubPushProof[]
    installationId: bigint
  }): Promise<GithubPushProof[]> {
    const shared: GithubPushProof[] = []
    for (const proof of args.proofs) {
      const installation = await this.client.repoInstallation({ repo: proof.fullName })
      if (installation?.installationId === args.installationId) shared.push(proof)
    }
    return shared
  }

  private forgetExpired(): void {
    for (const [key, held] of this.held) {
      if (held.expiresAt <= Date.now()) this.held.delete(key)
    }
  }
}
