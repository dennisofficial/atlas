import { CredentialPort, EAuthKind, toAccountId, type ApiKeyCredential } from '@dltech/atlas-core'

export class StaticKeyCredentials extends CredentialPort {
  private readonly apiKey: string

  constructor(apiKey: string) {
    super()
    this.apiKey = apiKey
  }

  override async read(): Promise<ApiKeyCredential> {
    return { kind: EAuthKind.ApiKey, accountId: toAccountId('sdk'), apiKey: this.apiKey }
  }

  override async discard(): Promise<void> {}
}
