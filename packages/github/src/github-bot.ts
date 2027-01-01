import { normalizedPrRepo } from '@dltech/atlas-core'

import {
  GithubAppRequestError,
  type GithubAppClient,
  type GithubAppToken,
} from './github-app-client'
import { EGithubBotRefusal, GithubBotLedger, type GithubBotRefusal } from './github-bot-ledger'
import { missingPublishingPermissionOf, publishingPermissionsOf } from './github-bot-permissions'
import { GithubPushProofs, type GithubPushProof } from './github-bot-proof'
import { githubLogOf } from './github-log'
import { credentialFingerprint } from './github-request-budget'

const MINIMUM_LIFETIME_MS = 30 * 60 * 1_000
const REFUSAL_STATUSES: readonly number[] = [401, 403, 404, 422]
const UNAUTHORIZED = 401

const logger = githubLogOf('GithubBot')

export type GithubBotAccess = ({ ok: true } & GithubAppToken) | { ok: false; reason: string }

export type GithubBotIdentity = { name: string; email: string }

export type GithubBotAsk = {
  userId: string
  userToken: () => Promise<string | null>
  repos: readonly string[]
  fresh?: boolean | undefined
}

type Proven = GithubPushProof & { asked: string }

type MintAsk = {
  userId: string
  credential: string
  primary: string
  proven: Proven
  alongside: readonly Proven[]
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
  private readonly ledger = new GithubBotLedger()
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
    const { userId } = ask
    const since = this.ledger.mark(userId)
    const userToken = await ask.userToken()
    if (userToken === null) {
      const why = `your Atlas Cloud account has no GitHub connection. Connect GitHub, so Atlas can confirm that you have push access to ${primary}.`
      await this.withdraw({ userId, why, refusal: { kind: EGithubBotRefusal.Connection } })
      return refused({ repo: primary, why })
    }
    const credential = credentialFingerprint(userToken)
    const answer = await this.proofs.prove({
      userId,
      repo: primary,
      token: userToken,
      fresh: ask.fresh,
    })
    if (!answer.ok) {
      const why = await this.withdrawDenied({
        userId,
        credential,
        repo: primary,
        status: answer.status,
      })
      return refused({ repo: primary, why })
    }
    const alongside = await this.provenAlongside({
      userId,
      userToken,
      fresh: ask.fresh,
      owners: [ownerOf(primary), ownerOf(answer.proof.fullName)],
      repos: others,
    })
    if (!alongside.ok) return refused({ repo: primary, why: alongside.why })
    const proven = { ...answer.proof, asked: primary }
    const ids = [proven, ...alongside.proven].map((proof) => proof.id).sort()
    const access = await this.tokenFor({
      key: [userId, credential, ...ids].join('\n'),
      since,
      userId,
      credential,
      primary,
      proven,
      alongside: alongside.proven,
    })
    if (!access.ok) return access
    const why = this.ledger.overtaken({ since, token: access.token })
    if (why === undefined) return access
    await this.revoke([access.token])
    return refused({ repo: primary, why })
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
  }): Promise<{ ok: true; proven: Proven[] } | { ok: false; why: string }> {
    const { userId } = args
    const credential = credentialFingerprint(args.userToken)
    const proven: Proven[] = []
    for (const repo of args.repos) {
      if (!args.owners.includes(ownerOf(repo))) continue
      const answer = await this.proofs.prove({
        userId,
        repo,
        token: args.userToken,
        fresh: args.fresh,
        keepDenial: true,
      })
      if (answer.ok) {
        proven.push({ ...answer.proof, asked: repo })
        continue
      }
      const { status } = answer
      const why = await this.withdrawDenied({ userId, credential, repo, status })
      if (status === UNAUTHORIZED) return { ok: false, why }
    }
    return { ok: true, proven }
  }

  private async withdrawDenied(args: {
    userId: string
    credential: string
    repo: string
    status: number
  }): Promise<string> {
    const { userId, credential, repo, status } = args
    const why = deniedWhy({ repo, status })
    const refusal: GithubBotRefusal =
      status === UNAUTHORIZED
        ? { kind: EGithubBotRefusal.Credential, credential }
        : { kind: EGithubBotRefusal.Repository, repo }
    await this.withdraw({ userId, why, refusal })
    return why
  }

  private async withdraw(args: {
    userId: string
    refusal: GithubBotRefusal
    why: string
  }): Promise<void> {
    this.proofs.forget(args)
    await this.revoke(this.ledger.refuse(args))
  }

  private async revoke(tokens: readonly string[]): Promise<void> {
    for (const [key, held] of this.held) {
      if (tokens.includes(held.token)) this.held.delete(key)
    }
    await Promise.all(this.ledger.claim(tokens).map((token) => this.revokeAtGithub(token)))
  }

  private async revokeAtGithub(token: string): Promise<void> {
    const attempt = () => this.client.revokeInstallationToken({ token })
    try {
      await attempt().catch(attempt)
    } catch (failure) {
      const why = failure instanceof Error ? failure.message : String(failure)
      logger.error(`could not revoke a bot token, so it lives until it expires: ${why}`)
    }
  }

  private async tokenFor(ask: MintAsk & { key: string; since: number }): Promise<GithubBotAccess> {
    const held = this.held.get(ask.key)
    if (held !== undefined && held.expiresAt - Date.now() > MINIMUM_LIFETIME_MS) return held

    const mintKey = [ask.key, ask.since].join('\n')
    const pending = this.minting.get(mintKey)
    if (pending !== undefined) return pending
    const minted = this.mint(ask)
    this.minting.set(mintKey, minted)
    try {
      const access = await minted
      this.forgetExpired()
      if (!access.ok) this.held.delete(ask.key)
      else if (this.ledger.overtaken({ since: ask.since, token: access.token }) === undefined) {
        this.held.set(ask.key, access)
      }
      return access
    } finally {
      this.minting.delete(mintKey)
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
      const repositories = [ask.proven, ...shared]
      const token = await this.client.mintInstallationToken({
        installationId: installation.installationId,
        repositoryIds: [...new Set(repositories.map((proof) => proof.id))],
        permissions: publishingPermissionsOf(installation.permissions),
      })
      this.ledger.release({
        token: token.token,
        expiresAt: token.expiresAt,
        userId: ask.userId,
        credential: ask.credential,
        repos: repositories.map(({ id, asked, fullName }) => ({ id, names: [asked, fullName] })),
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
    proofs: readonly Proven[]
    installationId: bigint
  }): Promise<Proven[]> {
    const shared: Proven[] = []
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
