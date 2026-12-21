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
  now?: () => number
}

const CREDENTIAL_REUSE_MS = 60_000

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

const wireOf = (args: { credential: Credential; provider: EAuthProvider }): ArtifactAiCredential =>
  args.credential.kind === EAuthKind.Oauth
    ? {
        provider: args.provider,
        kind: 'oauth',
        accountId: args.credential.accountId,
        accessToken: args.credential.accessToken,
        expiresAt: args.credential.expiresAt,
        ...(args.credential.providerAccountId === undefined
          ? {}
          : { providerAccountId: args.credential.providerAccountId }),
      }
    : {
        provider: args.provider,
        kind: 'api-key',
        accountId: args.credential.accountId,
        apiKey: args.credential.apiKey,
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
  const now = args.now ?? Date.now
  const state: {
    current: ArtifactAiCredential | undefined
    readAtMs: number
  } = { current: undefined, readAtMs: 0 }

  const reusable = (credential: ArtifactAiCredential): boolean => {
    const at = now()
    if (at - state.readAtMs >= CREDENTIAL_REUSE_MS) return false
    return credential.kind === 'api-key' || Date.parse(credential.expiresAt) > at
  }

  const remember = (credential: ArtifactAiCredential): ArtifactAiCredential => {
    state.current = credential
    state.readAtMs = now()
    return credential
  }

  const current = async (): Promise<ArtifactAiCredential> => {
    if (state.current !== undefined && reusable(state.current)) return state.current
    return remember(await args.ai.credential(args.credential))
  }

  const credentials: CredentialPort = {
    read: async () => credentialOf(await current()),
    discard: async (refused) => {
      remember(await args.ai.refresh(wireOf({ credential: refused, provider: providerId })))
    },
  }

  const base = createProviderModel({
    ref: { providerId, modelId: args.model },
    credentials,
    effort: () => args.effort ?? EEffort.Medium,
    ...(args.fetch === undefined ? {} : { fetch: args.fetch }),
  })

  const rotate = async (tried: string[]): Promise<boolean> => {
    const present = state.current
    if (present === undefined) return false
    tried.push(present.accountId)
    try {
      const next = await args.ai.rotate(present, [...tried])
      if (tried.includes(next.accountId)) return false
      remember(next)
      return true
    } catch {
      return false
    }
  }

  const withRotation = async <Result>(call: () => PromiseLike<Result>): Promise<Result> => {
    const tried: string[] = []
    for (;;) {
      try {
        return await call()
      } catch (error) {
        const quota = quotaFailureOf({ error, providerId, modelId: args.model })
        if (!quota || !(await rotate(tried))) throw error
      }
    }
  }

  return {
    specificationVersion: base.specificationVersion,
    provider: base.provider,
    modelId: base.modelId,
    supportedUrls: base.supportedUrls,
    doGenerate: (options) => withRotation(() => base.doGenerate(options)),
    doStream: (options) => withRotation(() => base.doStream(options)),
  }
}
