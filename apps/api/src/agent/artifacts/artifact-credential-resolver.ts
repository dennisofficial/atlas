import {
  EArtifactAiError,
  artifactAiAccountIdName,
  type ArtifactAiEnv,
} from '@dltech/atlas-artifacts'
import {
  EAuthProvider,
  chooseArtifactAiAccount,
  isChosenAccount,
  parseArtifactAiCredential,
  type ArtifactAiCredentialName,
} from '@dltech/atlas-core'
import {
  accountCredentialOf,
  parsedAccountsOf,
  type ActiveAccountRowLike,
  type ParsedAccount,
  type SealedAccountRowLike,
} from '@dltech/atlas-credentials'
import type { Db } from '@dltech/atlas-db'
import { CredentialError } from '@dltech/atlas-model-runtime'
import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { ModelTokenService } from '../tokens/model-token-service'
import { OauthConnectionStore } from '../tokens/oauth-connection-store'
import type { IssuedModelToken } from '../tokens/oauth-types'
import type { TokenFetch } from '../tokens/anthropic-token-endpoint'

export class ArtifactAiCredentialError extends Error {
  constructor(
    public readonly code: EArtifactAiError,
    message: string,
  ) {
    super(message)
    this.name = 'ArtifactAiCredentialError'
  }
}

type AccountRows = {
  accounts: readonly SealedAccountRowLike[]
  active: readonly ActiveAccountRowLike[]
}

type Resolved = { value: string; expiresAt?: string | undefined; accountId?: string | undefined }

export type ArtifactCredentialResolverArgs = {
  db: Db
  cipher: Pick<SecretCipher, 'decrypt'>
  tokens: Pick<ModelTokenService, 'issue'>
}

export class ArtifactCredentialResolver {
  constructor(private readonly args: ArtifactCredentialResolverArgs) {}

  async env(input: {
    userId: string
    declared: Readonly<Record<string, string>>
  }): Promise<ArtifactAiEnv> {
    const rows = await this.rows(input.userId)
    const parsed = parsedAccountsOf(rows.accounts)
    const values: Record<string, string> = {}
    let earliestExpiry: number | undefined
    for (const [name, credentialName] of Object.entries(input.declared)) {
      const resolved = await this.resolveName({
        userId: input.userId,
        name: credentialName,
        rows,
        parsed,
      })
      if (resolved === undefined) continue
      values[name] = resolved.value
      if (resolved.expiresAt !== undefined) {
        const at = Date.parse(resolved.expiresAt)
        if (Number.isFinite(at) && (earliestExpiry === undefined || at < earliestExpiry)) {
          earliestExpiry = at
        }
      }
      const parsedName = parseArtifactAiCredential(credentialName)
      if (parsedName?.provider === EAuthProvider.OpenAI && resolved.accountId !== undefined) {
        values[artifactAiAccountIdName(name)] = resolved.accountId
      }
    }
    return {
      values,
      ...(earliestExpiry === undefined
        ? {}
        : { expiresAt: new Date(earliestExpiry).toISOString() }),
    }
  }

  private async resolveName(input: {
    userId: string
    name: string
    rows: AccountRows
    parsed: readonly ParsedAccount<SealedAccountRowLike>[]
  }): Promise<Resolved | undefined> {
    const name = parseArtifactAiCredential(input.name)
    if (name === undefined) return undefined
    try {
      return await this.resolve({
        userId: input.userId,
        name,
        rows: input.rows,
        parsed: input.parsed,
      })
    } catch (error) {
      if (error instanceof ArtifactAiCredentialError || error instanceof CredentialError) {
        return undefined
      }
      throw error
    }
  }

  private async resolve(input: {
    userId: string
    name: ArtifactAiCredentialName
    rows: AccountRows
    parsed: readonly ParsedAccount<SealedAccountRowLike>[]
  }): Promise<Resolved | undefined> {
    const choice = chooseArtifactAiAccount({
      accounts: input.parsed.map((entry) => entry.account),
      activeAccounts: input.rows.active,
      name: input.name,
    })
    if (!isChosenAccount(choice)) return undefined
    const entry = input.parsed.find((candidate) => candidate.account.id === choice.account.id)
    if (entry === undefined) return undefined
    const credential = accountCredentialOf({
      row: entry.row,
      unseal: (sealed) => this.args.cipher.decrypt(sealed),
    })
    if (credential === undefined) return undefined
    if (credential.kind === 'api-key') return { value: credential.apiKey }
    if (credential.connectionId === undefined) return undefined
    const issued = await this.issue({
      userId: input.userId,
      connectionId: credential.connectionId,
    })
    return {
      value: issued.accessToken,
      expiresAt: issued.expiresAt,
      ...(issued.providerAccountId === undefined ? {} : { accountId: issued.providerAccountId }),
    }
  }

  private async rows(userId: string): Promise<AccountRows> {
    const [accounts, active] = await Promise.all([
      this.args.db.orm.public.AgentAccount.where({ userId }).all(),
      this.args.db.orm.public.ActiveAccount.where({ userId }).all(),
    ])
    return { accounts, active }
  }

  private async issue(input: Parameters<ModelTokenService['issue']>[0]): Promise<IssuedModelToken> {
    return await this.args.tokens.issue(input)
  }
}

export const artifactCredentialResolverOf = (args: {
  db: Db
  cipher: Pick<SecretCipher, 'encrypt' | 'decrypt'>
  now?: (() => number) | undefined
  fetchFn?: TokenFetch | undefined
}): ArtifactCredentialResolver =>
  new ArtifactCredentialResolver({
    db: args.db,
    cipher: args.cipher,
    tokens: new ModelTokenService({
      store: new OauthConnectionStore(args.db),
      cipher: args.cipher,
      now: args.now,
      fetchFn: args.fetchFn,
    }),
  })
