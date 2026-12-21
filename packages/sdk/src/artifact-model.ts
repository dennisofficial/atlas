import type { LanguageModelV4 } from '@ai-sdk/provider'
import {
  CredentialPort,
  EAuthKind,
  EEffort,
  parseArtifactAiCredential,
  rotatesOn,
  toAccountId,
  type Credential,
  type EAuthProvider,
} from '@dltech/atlas-core'
import { createProviderModel, normalizeProviderFailure } from '@dltech/atlas-model-runtime'

export type ArtifactAiOauthCredential = {
  provider: EAuthProvider
  kind: 'oauth'
  accountId: string
  accessToken: string
  expiresAt: string
  providerAccountId?: string
}

export type ArtifactAiApiKeyCredential = {
  provider: EAuthProvider
  kind: 'api-key'
  accountId: string
  apiKey: string
}

export type ArtifactAiCredential = ArtifactAiOauthCredential | ArtifactAiApiKeyCredential

export type ArtifactAi = {
  credential(name: string): Promise<ArtifactAiCredential>
  refresh(credential: ArtifactAiCredential): Promise<ArtifactAiCredential>
  rotate(credential: ArtifactAiCredential, tried?: string[]): Promise<ArtifactAiCredential>
}

export type ArtifactModelArgs = {
  ai: ArtifactAi
  credential: string
  model: string
  effort?: EEffort
  fetch?: typeof fetch
}

const credentialOf = (wire: ArtifactAiCredential): Credential =>
  wire.kind === 'oauth'
    ? {
        kind: EAuthKind.Oauth,
        accountId: toAccountId(wire.accountId),
        accessToken: wire.accessToken,
        expiresAt: wire.expiresAt,
        ...(wire.providerAccountId === undefined
          ? {}
          : { providerAccountId: wire.providerAccountId }),
      }
    : {
        kind: EAuthKind.ApiKey,
        accountId: toAccountId(wire.accountId),
        apiKey: wire.apiKey,
      }

const quotaFailureOf = (args: { error: unknown; providerId: string; modelId: string }): boolean => {
  try {
    return rotatesOn(
      normalizeProviderFailure({
        cause: args.error,
        providerId: args.providerId,
        modelId: args.modelId,
        nowMs: Date.now(),
      }),
    )
  } catch {
    return false
  }
}

export function artifactModel(args: ArtifactModelArgs): LanguageModelV4 {
  const name = parseArtifactAiCredential(args.credential)
  if (name === undefined) throw new Error(`unknown artifact ai credential ${args.credential}`)
  const providerId = name.provider
  const state: { current: ArtifactAiCredential | undefined; tried: string[] } = {
    current: undefined,
    tried: [],
  }

  const current = async (): Promise<ArtifactAiCredential> => {
    if (state.current !== undefined) return state.current
    state.current = await args.ai.credential(args.credential)
    return state.current
  }

  const credentials: CredentialPort = {
    read: async () => credentialOf(await current()),
    discard: async () => {
      state.current = await args.ai.refresh(await current())
    },
  }

  const base = createProviderModel({
    ref: { providerId, modelId: args.model },
    credentials,
    effort: () => args.effort ?? EEffort.Medium,
    ...(args.fetch === undefined ? {} : { fetch: args.fetch }),
  })

  const rotate = async (): Promise<boolean> => {
    const present = state.current
    if (present === undefined) return false
    const tried = [...state.tried, present.accountId]
    try {
      state.current = await args.ai.rotate(present, tried)
    } catch {
      return false
    }
    state.tried = tried
    return true
  }

  const retryable = async (error: unknown): Promise<boolean> =>
    quotaFailureOf({ error, providerId, modelId: args.model }) && (await rotate())

  return {
    specificationVersion: base.specificationVersion,
    provider: base.provider,
    modelId: base.modelId,
    supportedUrls: base.supportedUrls,
    doGenerate: async (options) => {
      for (;;) {
        try {
          return await base.doGenerate(options)
        } catch (error) {
          if (!(await retryable(error))) throw error
        }
      }
    },
    doStream: async (options) => {
      for (;;) {
        try {
          return await base.doStream(options)
        } catch (error) {
          if (!(await retryable(error))) throw error
        }
      }
    },
  }
}
