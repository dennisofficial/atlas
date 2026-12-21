import {
  ARTIFACT_AI_CREDENTIAL_HEADER,
  ARTIFACT_AI_CREDENTIAL_PATH,
  ArtifactAiError,
  EArtifactAiError,
  artifactAiCredentialErrorSchema,
  artifactAiCredentialSchema,
  type ArtifactAiCredential,
  type ArtifactAiCredentialRequest,
} from '@dltech/atlas-artifacts'

const failureOf = async (response: Response): Promise<ArtifactAiError> => {
  const body = await response.json().catch(() => null)
  const parsed = artifactAiCredentialErrorSchema.safeParse(body)
  if (parsed.success) return new ArtifactAiError(parsed.data.code, parsed.data.message)
  return new ArtifactAiError(
    EArtifactAiError.Invalid,
    `artifact ai request failed with ${response.status}`,
  )
}

export async function callArtifactAi(args: {
  origin: string | undefined
  secret: string | undefined
  request: ArtifactAiCredentialRequest
  fetchFn?: typeof fetch | undefined
}): Promise<ArtifactAiCredential> {
  const origin = args.origin
  const secret = args.secret
  if (origin === undefined || origin.length === 0 || secret === undefined || secret.length === 0) {
    throw new ArtifactAiError(
      EArtifactAiError.Unavailable,
      'artifact ai credentials are not configured',
    )
  }
  const fetchFn = args.fetchFn ?? fetch
  const response = await fetchFn(`${origin}${ARTIFACT_AI_CREDENTIAL_PATH}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [ARTIFACT_AI_CREDENTIAL_HEADER]: secret,
    },
    body: JSON.stringify(args.request),
  })
  if (!response.ok) throw await failureOf(response)
  const parsed = artifactAiCredentialSchema.safeParse(await response.json())
  if (!parsed.success) {
    throw new ArtifactAiError(
      EArtifactAiError.Invalid,
      'the artifact ai response did not match the credential shape',
    )
  }
  return parsed.data
}
