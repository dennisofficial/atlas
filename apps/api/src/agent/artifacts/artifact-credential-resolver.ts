import {
  EArtifactAiError,
  type ArtifactAiCredential,
  type ArtifactAiOauthCredential,
} from '@dltech/atlas-artifacts'
import {
  EAuthKind,
  declaresArtifactAiCredentialKind,
  declaresArtifactAiName,
  isChosenAccount,
  parseArtifactAiCredential,
  chooseArtifactAiAccount,
  type EAuthProvider,
} from '@dltech/atlas-core'
import {
  accountCredentialOf,
  authProviderOf,
  parsedAccountsOf,
  type ActiveAccountRowLike,
  type SealedAccountRowLike,
} from '@dltech/atlas-credentials'
import type { Db } from '@dltech/atlas-db'
import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { rotateActiveAccount } from '../model/account-rotation'
import { ModelTokenService } from '../tokens/model-token-service'
import { OauthConnectionStore } from '../tokens/oauth-connection-store'
import type { IssuedModelToken } from '../tokens/oauth-types'

export class ArtifactAiCredentialError extends Error {
  constructor(
    public readonly code: EArtifactAiError,
    message: string,
  ) {
    super(message)
    this.name = 'ArtifactAiCredentialError'
  }
}

const invalid = (message = 'the ai credential request is invalid') =>
  new ArtifactAiCredentialError(EArtifactAiError.Invalid, message)
const notDeclared = () =>
  new ArtifactAiCredentialError(EArtifactAiError.NotDeclared, 'the ai credential is not declared')
const missing = () =>
  new ArtifactAiCredentialError(
    EArtifactAiError.Missing,
    'the account has no such provider credential',
  )
const expired = () =>
  new ArtifactAiCredentialError(
    EArtifactAiError.Expired,
    'the provider connection needs a fresh login',
  )
const rotationExhausted = () =>
  new ArtifactAiCredentialError(
    EArtifactAiError.RotationExhausted,
    'no other provider account is left',
  )

type AccountRows = {
  accounts: readonly SealedAccountRowLike[]
  active: readonly ActiveAccountRowLike[]
}

const providerOf = (value: string): EAuthProvider => {
  const provider = authProviderOf(value)
  if (provider === undefined) throw invalid()
  return provider
}

const oauthOf = (args: {
  provider: EAuthProvider
  accountId: string
  issued: IssuedModelToken
}): ArtifactAiOauthCredential => ({
  provider: args.provider,
  kind: EAuthKind.Oauth,
  accountId: args.accountId,
  accessToken: args.issued.accessToken,
  expiresAt: args.issued.expiresAt,
  ...(args.issued.providerAccountId === undefined
    ? {}
    : { providerAccountId: args.issued.providerAccountId }),
})

export type ArtifactCredentialResolverArgs = {
  db: Db
  cipher: Pick<SecretCipher, 'decrypt'>
  tokens: Pick<ModelTokenService, 'issue'>
}

export class ArtifactCredentialResolver {
  constructor(private readonly args: ArtifactCredentialResolverArgs) {}

  async read(input: {
    userId: string
    name: string
    declared: readonly string[]
  }): Promise<ArtifactAiCredential> {
    const name = parseArtifactAiCredential(input.name)
    if (name === undefined) throw invalid(`unknown ai credential ${input.name}`)
    if (!declaresArtifactAiName({ declared: input.declared, name })) throw notDeclared()
    return await this.credentialForName({ userId: input.userId, name })
  }

  async refresh(input: {
    userId: string
    declared: readonly string[]
    credential: ArtifactAiCredential
  }): Promise<ArtifactAiCredential> {
    const provider = providerOf(input.credential.provider)
    if (
      !declaresArtifactAiCredentialKind({
        declared: input.declared,
        provider,
        kind: input.credential.kind,
      })
    )
      throw notDeclared()
    if (input.credential.kind === EAuthKind.ApiKey) {
      return await this.credentialForName({
        userId: input.userId,
        name: { provider, kind: EAuthKind.ApiKey },
      })
    }
    const rows = await this.rows(input.userId)
    const row = rows.accounts.find((account) => account.id === input.credential.accountId)
    if (row === undefined || row.provider !== provider) throw missing()
    const current = accountCredentialOf({
      row,
      unseal: (sealed) => this.args.cipher.decrypt(sealed),
    })
    if (current === undefined || current.kind !== 'plan' || current.connectionId === undefined)
      throw expired()
    const issued = await this.args.tokens.issue({
      userId: input.userId,
      connectionId: current.connectionId,
      rejectedAccessToken: input.credential.accessToken,
    })
    return oauthOf({ provider, accountId: row.id, issued })
  }

  async rotate(input: {
    userId: string
    declared: readonly string[]
    credential: ArtifactAiCredential
    tried?: readonly string[] | undefined
  }): Promise<ArtifactAiCredential> {
    const provider = providerOf(input.credential.provider)
    if (
      !declaresArtifactAiCredentialKind({
        declared: input.declared,
        provider,
        kind: input.credential.kind,
      })
    )
      throw notDeclared()
    const next = await rotateActiveAccount({
      db: this.args.db,
      userId: input.userId,
      provider,
      fromAccountId: input.credential.accountId,
      tried: input.tried ?? [],
    })
    if (next === undefined) throw rotationExhausted()
    return await this.credentialForName({
      userId: input.userId,
      name: { provider, kind: input.credential.kind },
    })
  }

  private async rows(userId: string): Promise<AccountRows> {
    const [accounts, active] = await Promise.all([
      this.args.db.orm.public.AgentAccount.where({ userId }).all(),
      this.args.db.orm.public.ActiveAccount.where({ userId }).all(),
    ])
    return { accounts, active }
  }

  private async credentialForName(input: {
    userId: string
    name: { provider: EAuthProvider; kind?: EAuthKind | undefined }
  }): Promise<ArtifactAiCredential> {
    const rows = await this.rows(input.userId)
    const parsed = parsedAccountsOf(rows.accounts)
    const choice = chooseArtifactAiAccount({
      accounts: parsed.map((entry) => entry.account),
      activeAccounts: rows.active,
      name: input.name,
    })
    if (!isChosenAccount(choice)) throw missing()
    const entry = parsed.find((candidate) => candidate.account.id === choice.account.id)
    if (entry === undefined) throw missing()
    const credential = accountCredentialOf({
      row: entry.row,
      unseal: (sealed) => this.args.cipher.decrypt(sealed),
    })
    if (credential === undefined) throw missing()
    const provider = providerOf(entry.row.provider)
    if (credential.kind === 'api-key') {
      return {
        provider,
        kind: EAuthKind.ApiKey,
        accountId: entry.row.id,
        apiKey: credential.apiKey,
      }
    }
    if (credential.connectionId === undefined) throw expired()
    const issued = await this.args.tokens.issue({
      userId: input.userId,
      connectionId: credential.connectionId,
    })
    return oauthOf({ provider, accountId: entry.row.id, issued })
  }
}

export const artifactCredentialResolverOf = (args: {
  db: Db
  cipher: Pick<SecretCipher, 'encrypt' | 'decrypt'>
}): ArtifactCredentialResolver =>
  new ArtifactCredentialResolver({
    db: args.db,
    cipher: args.cipher,
    tokens: new ModelTokenService({
      store: new OauthConnectionStore(args.db),
      cipher: args.cipher,
    }),
  })
