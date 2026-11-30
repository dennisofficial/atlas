import { ESandboxProvider } from '@dltech/atlas-protocol'

import type { SandboxCredentials } from '../sandbox/sandbox-provider'
import type { PodsEnv } from '../env'

export type PlatformCredentialGap = { configured: false; gap: 'platform-credential' }

export const platformCredentialsOf = (args: {
  env: Pick<PodsEnv, 'agent37'>
}): SandboxCredentials | PlatformCredentialGap => {
  const agent37 = args.env.agent37
  if (agent37 === null) return { configured: false, gap: 'platform-credential' }
  return { provider: ESandboxProvider.Agent37, apiKey: agent37.apiKey }
}
