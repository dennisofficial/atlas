import {
  CredentialPort,
  EAuthKind,
  PROVIDER_SPECS,
  toAccountId,
  type ApiKeyCredential,
} from '@dltech/atlas-core'

import { MissingCredentialsError } from './errors'

const apiKeyVariableOf = (providerId: string): string | undefined =>
  PROVIDER_SPECS.find((spec) => spec.provider === providerId)?.apiKeyVariable

export class EnvCredentials extends CredentialPort {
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

export { ModelAuthCredentials, TokenCredentials } from '@dltech/atlas-model-runtime'
export type { ModelAuth, OauthToken } from '@dltech/atlas-model-runtime'
