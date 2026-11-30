import type { SandboxCredentials } from '../sandbox/sandbox-provider'
import type { PodsEnv } from '../env'

export const PLATFORM_CREDENTIAL_GAP = 'platform-credential'

export type PlatformCredentialGap = { configured: false; gap: typeof PLATFORM_CREDENTIAL_GAP }

export const platformCredentialsOf = (args: {
  env: Pick<PodsEnv, 'agent37'>
}): SandboxCredentials | PlatformCredentialGap => {
  const agent37 = args.env.agent37
  if (agent37 === null) return { configured: false, gap: PLATFORM_CREDENTIAL_GAP }
  return { apiKey: agent37.apiKey }
}
