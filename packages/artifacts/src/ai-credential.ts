import {
  EAuthKind,
  EAuthProvider,
  parseArtifactAiCredential,
  type ArtifactAiCredentialName,
} from '@dltech/atlas-core'
import { z } from 'zod'

export const ARTIFACT_AI_CREDENTIAL_PATH = '/v1/artifacts-host/credential'

export const ARTIFACT_AI_CREDENTIAL_HEADER = 'x-artifacts-host-secret'

export enum EArtifactAiError {
  NotDeclared = 'ai-credential-not-declared',
  Missing = 'ai-credential-missing',
  Expired = 'ai-credential-expired',
  RotationExhausted = 'ai-rotation-exhausted',
  Invalid = 'ai-credential-invalid',
  Unauthorized = 'ai-credential-unauthorized',
  ArtifactNotFound = 'ai-artifact-not-found',
  Unavailable = 'ai-credential-unavailable',
}

export class ArtifactAiError extends Error {
  constructor(
    public readonly code: EArtifactAiError,
    message: string,
  ) {
    super(message)
    this.name = 'ArtifactAiError'
  }
}

export type ArtifactAiOauthCredential = {
  provider: EAuthProvider
  kind: EAuthKind.Oauth
  accountId: string
  accessToken: string
  expiresAt: string
  providerAccountId?: string | undefined
}

export type ArtifactAiApiKeyCredential = {
  provider: EAuthProvider
  kind: EAuthKind.ApiKey
  accountId: string
  apiKey: string
}

export type ArtifactAiCredential = ArtifactAiOauthCredential | ArtifactAiApiKeyCredential

export type ArtifactAiCredentialRequest =
  | { action: 'read'; subdomain: string; name: string }
  | { action: 'refresh'; subdomain: string; credential: ArtifactAiCredential }
  | {
      action: 'rotate'
      subdomain: string
      credential: ArtifactAiCredential
      tried?: string[] | undefined
    }

export type ArtifactAiCredentialErrorBody = { code: EArtifactAiError; message: string }

export const artifactAiCredentialErrorSchema = z.strictObject({
  code: z.enum(EArtifactAiError),
  message: z.string(),
})

export const artifactAiCredentialSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    provider: z.enum(EAuthProvider),
    kind: z.literal(EAuthKind.Oauth),
    accountId: z.string().min(1),
    accessToken: z.string().min(1),
    expiresAt: z.string().min(1),
    providerAccountId: z.string().min(1).optional(),
  }),
  z.strictObject({
    provider: z.enum(EAuthProvider),
    kind: z.literal(EAuthKind.ApiKey),
    accountId: z.string().min(1),
    apiKey: z.string().min(1),
  }),
])

export const artifactAiCredentialRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('read'),
    subdomain: z.string().min(1),
    name: z.string().min(1),
  }),
  z.strictObject({
    action: z.literal('refresh'),
    subdomain: z.string().min(1),
    credential: artifactAiCredentialSchema,
  }),
  z.strictObject({
    action: z.literal('rotate'),
    subdomain: z.string().min(1),
    credential: artifactAiCredentialSchema,
    tried: z.array(z.string()).optional(),
  }),
])

export function credentialNameOf(value: string): ArtifactAiCredentialName | undefined {
  return parseArtifactAiCredential(value)
}

export function aiCredentialsOf(spec: {
  ai?: { credentials: string[] } | undefined
}): readonly string[] {
  return spec.ai?.credentials ?? []
}
