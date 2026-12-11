import {
  ANTHROPIC_PROVIDER_ID,
  CredentialPort,
  EAuthKind,
  PROVIDER_SPECS,
  toAccountId,
  type ApiKeyCredential,
  type Credential,
  type CredentialRequest,
  type OauthCredential,
} from '@dltech/atlas-core'
import {
  GATEWAY_PROVIDER_ID,
  INFERENCE_PROVIDER_ID,
  OPENAI_PROVIDER_ID,
  OPENROUTER_PROVIDER_ID,
  StaticKeyCredentials,
} from '@dltech/atlas-model-runtime'

import { MissingCredentialsError } from './errors'

export type OauthToken = {
  accessToken: string
  expiresAt?: string | undefined
  accountId?: string | undefined
}

export type ModelAuth =
  | { apiKey: string }
  | { accessToken: string }
  | { accessToken: () => Promise<OauthToken> }
  | CredentialPort

export type ProviderId =
  | typeof ANTHROPIC_PROVIDER_ID
  | typeof OPENAI_PROVIDER_ID
  | typeof OPENROUTER_PROVIDER_ID
  | typeof INFERENCE_PROVIDER_ID
  | typeof GATEWAY_PROVIDER_ID

export type ProviderAuth = Partial<Record<ProviderId, ModelAuth>>

export type AuthSource =
  | ProviderAuth
  | ((provider: string) => ModelAuth | undefined | Promise<ModelAuth | undefined>)

const FAR_FUTURE = '9999-12-31T23:59:59.999Z'

const oauthCredentialOf = (token: OauthToken): OauthCredential => ({
  kind: EAuthKind.Oauth,
  accountId: toAccountId('sdk'),
  accessToken: token.accessToken,
  expiresAt: token.expiresAt ?? FAR_FUTURE,
  ...(token.accountId === undefined ? {} : { providerAccountId: token.accountId }),
})

const isExpired = (token: OauthToken, nowMs: number): boolean =>
  token.expiresAt !== undefined && Date.parse(token.expiresAt) <= nowMs

export class TokenCredentials extends CredentialPort {
  private cached: OauthToken | undefined

  constructor(private readonly token: () => Promise<OauthToken>) {
    super()
  }

  async read(_request?: CredentialRequest): Promise<Credential> {
    if (this.cached === undefined || isExpired(this.cached, Date.now()))
      this.cached = await this.token()
    return oauthCredentialOf(this.cached)
  }

  async discard(_credential: Credential): Promise<void> {
    this.cached = undefined
  }
}

const apiKeyVariableOf = (providerId: string): string | undefined =>
  PROVIDER_SPECS.find((spec) => spec.provider === providerId)?.apiKeyVariable

class EnvCredentials extends CredentialPort {
  constructor(
    private readonly args: {
      providerId: string
      env: Record<string, string | undefined>
    },
  ) {
    super()
  }

  async read(): Promise<ApiKeyCredential> {
    const variable = apiKeyVariableOf(this.args.providerId)
    if (variable === undefined)
      throw new MissingCredentialsError(this.args.providerId, 'pass auth for this provider')
    const key = this.args.env[variable]
    if (key === undefined || key === '')
      throw new MissingCredentialsError(
        this.args.providerId,
        `set ${variable} or pass auth for this provider`,
      )
    return { kind: EAuthKind.ApiKey, accountId: toAccountId('sdk'), apiKey: key }
  }

  async discard(): Promise<void> {}
}

const portFor = (args: {
  providerId: string
  env: Record<string, string | undefined>
  auth: ModelAuth | undefined
}): CredentialPort => {
  const auth = args.auth
  if (auth === undefined) return new EnvCredentials({ providerId: args.providerId, env: args.env })
  if (auth instanceof CredentialPort) return auth
  if ('apiKey' in auth) return new StaticKeyCredentials(auth.apiKey)
  if (typeof auth.accessToken === 'string') {
    const accessToken = auth.accessToken
    return new TokenCredentials(async () => ({ accessToken }))
  }
  return new TokenCredentials(auth.accessToken)
}

class ProviderCredentials extends CredentialPort {
  private current: { auth: ModelAuth | undefined; port: CredentialPort } | undefined

  constructor(
    private readonly args: {
      providerId: string
      env: Record<string, string | undefined>
      auth: () => ModelAuth | undefined | Promise<ModelAuth | undefined>
    },
  ) {
    super()
  }

  private async resolve(): Promise<CredentialPort> {
    const auth = await this.args.auth()
    if (this.current === undefined || this.current.auth !== auth) {
      this.current = {
        auth,
        port: portFor({ providerId: this.args.providerId, env: this.args.env, auth }),
      }
    }
    return this.current.port
  }

  async read(request?: CredentialRequest): Promise<Credential> {
    return (await this.resolve()).read(request)
  }

  async discard(credential: Credential): Promise<void> {
    await (await this.resolve()).discard(credential)
  }
}

export type CredentialRegistry = {
  port(providerId: string): CredentialPort
}

export const createCredentialRegistry = (args: {
  auth?: AuthSource | undefined
  env: Record<string, string | undefined>
}): CredentialRegistry => {
  const resolveAuth = (provider: string): ModelAuth | undefined | Promise<ModelAuth | undefined> =>
    typeof args.auth === 'function' ? args.auth(provider) : args.auth?.[provider as ProviderId]
  const ports = new Map<string, ProviderCredentials>()
  const port = (providerId: string): CredentialPort => {
    const existing = ports.get(providerId)
    if (existing !== undefined) return existing
    const created = new ProviderCredentials({
      providerId,
      env: args.env,
      auth: () => resolveAuth(providerId),
    })
    ports.set(providerId, created)
    return created
  }
  return {
    port,
  }
}
