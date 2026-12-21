import type { LanguageModelV4 } from '@ai-sdk/provider'
import {
  CredentialPort,
  EAuthKind,
  EFFORT_LADDER,
  EEffort,
  toAccountId,
  type Credential,
  type EAuthProvider,
} from '@dltech/atlas-core'
import { createProviderModel } from '@dltech/atlas-model-runtime'

export type ArtifactModelArgs = {
  provider: `${EAuthProvider}`
  kind: `${EAuthKind}`
  token: string
  model: string
  accountId?: string | undefined
  effort?: `${EEffort}`
  fetch?: typeof fetch | undefined
}

const UNKNOWN_EXPIRY = '9999-12-31T00:00:00.000Z'

const STATIC_ACCOUNT_ID = 'artifact'

const effortOf = (effort: `${EEffort}` | undefined): EEffort =>
  EFFORT_LADDER.find((rung) => rung === effort) ?? EEffort.Medium

const credentialOf = (args: ArtifactModelArgs): Credential =>
  args.kind === EAuthKind.Oauth
    ? {
        kind: EAuthKind.Oauth,
        accountId: toAccountId(args.accountId ?? STATIC_ACCOUNT_ID),
        accessToken: args.token,
        expiresAt: UNKNOWN_EXPIRY,
        ...(args.accountId === undefined ? {} : { providerAccountId: args.accountId }),
      }
    : {
        kind: EAuthKind.ApiKey,
        accountId: toAccountId(args.accountId ?? STATIC_ACCOUNT_ID),
        apiKey: args.token,
      }

export function artifactModel(args: ArtifactModelArgs): LanguageModelV4 {
  const credential = credentialOf(args)
  const credentials: CredentialPort = {
    read: async () => credential,
    discard: async () => {},
  }
  return createProviderModel({
    ref: { providerId: args.provider, modelId: args.model },
    credentials,
    effort: () => effortOf(args.effort),
    ...(args.fetch === undefined ? {} : { fetch: args.fetch }),
  })
}
