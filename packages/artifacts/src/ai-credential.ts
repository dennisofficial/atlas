import { parseArtifactAiCredential } from '@dltech/atlas-core'
import { z } from 'zod'

export const ARTIFACT_AI_CREDENTIAL_PATH = '/v1/artifacts-host/credential'

export const ARTIFACT_AI_CREDENTIAL_HEADER = 'x-artifacts-host-secret'

export enum EArtifactAiError {
  NotDeclared = 'ai-credential-not-declared',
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

export type ArtifactAiEnv = {
  values: Record<string, string>
  expiresAt?: string | undefined
}

export const artifactAiCredentialErrorSchema = z.strictObject({
  code: z.enum(EArtifactAiError),
  message: z.string(),
})

export const artifactAiEnvSchema = z.strictObject({
  values: z.record(z.string(), z.string()),
  expiresAt: z.string().min(1).optional(),
})

export const artifactAiEnvRequestSchema = z.strictObject({
  action: z.literal('env'),
  subdomain: z.string().min(1),
})

export type ArtifactAiEnvRequest = z.infer<typeof artifactAiEnvRequestSchema>

export const ARTIFACT_AI_ACCOUNT_ID_SUFFIX = '_ACCOUNT_ID'

export const artifactAiAccountIdName = (name: string): string =>
  `${name}${ARTIFACT_AI_ACCOUNT_ID_SUFFIX}`

export function credentialNameOf(value: string): ReturnType<typeof parseArtifactAiCredential> {
  return parseArtifactAiCredential(value)
}

export function aiEnvOf(spec: {
  ai?: { env: Record<string, string> } | undefined
}): Record<string, string> {
  return spec.ai?.env ?? {}
}
