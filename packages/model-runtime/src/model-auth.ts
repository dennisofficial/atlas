import {
  CredentialPort,
  EAuthKind,
  toAccountId,
  type ApiKeyCredential,
  type Credential,
  type CredentialRequest,
  type OauthCredential,
} from '@dltech/atlas-core'

import { StaticKeyCredentials } from './static-key-credentials'

export type OauthToken = Pick<OauthCredential, 'accessToken'> &
  Partial<Pick<OauthCredential, 'expiresAt' | 'providerAccountId'>>

export type ModelAuth =
  | Pick<ApiKeyCredential, 'apiKey'>
  | Pick<OauthCredential, 'accessToken'>
  | { accessToken: () => Promise<OauthToken> }
  | CredentialPort

const FAR_FUTURE = '9999-12-31T23:59:59.999Z'

const oauthCredentialOf = (token: OauthToken): OauthCredential => ({
  kind: EAuthKind.Oauth,
  accountId: toAccountId('sdk'),
  accessToken: token.accessToken,
  expiresAt: token.expiresAt ?? FAR_FUTURE,
  ...(token.providerAccountId === undefined ? {} : { providerAccountId: token.providerAccountId }),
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

export const portFor = (auth: ModelAuth): CredentialPort => {
  if (auth instanceof CredentialPort) return auth
  if ('apiKey' in auth) return new StaticKeyCredentials(auth.apiKey)
  if (typeof auth.accessToken === 'string') {
    const accessToken = auth.accessToken
    return new TokenCredentials(async () => ({ accessToken }))
  }
  return new TokenCredentials(auth.accessToken)
}

export class ModelAuthCredentials extends CredentialPort {
  private current: { auth: ModelAuth | undefined; port: CredentialPort } | undefined

  constructor(
    private readonly args: {
      latestAuth: () => ModelAuth | undefined
      fallback: CredentialPort
    },
  ) {
    super()
  }

  private resolve(): CredentialPort {
    const auth = this.args.latestAuth()
    if (this.current === undefined || this.current.auth !== auth) {
      this.current = {
        auth,
        port: auth === undefined ? this.args.fallback : portFor(auth),
      }
    }
    return this.current.port
  }

  async read(request?: CredentialRequest): Promise<Credential> {
    return this.resolve().read(request)
  }

  async discard(credential: Credential): Promise<void> {
    await this.resolve().discard(credential)
  }
}
