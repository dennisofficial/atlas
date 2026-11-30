import type { Db } from '@dltech/atlas-db'

import type { PodsEnv } from '../env'

import type { SandboxConfigSource } from '../config/sandbox-config'
import { sandboxConfigSourceOf } from '../config/sandbox-config'
import { PLATFORM_CREDENTIAL_GAP } from '../config/platform-credentials'
import { SandboxNotConfiguredError } from '../runtime/sandbox-not-configured-error'
import type { SandboxProvider } from './sandbox-provider'
import { sandboxProviderOf, type SandboxProvidersEnv } from './sandbox-providers'
import { recordSandboxRunClose } from './sandbox-runs'

export type SandboxSleeper = {
  sleep(args: { sandboxSessionId: string }): Promise<void>
}

/**
 * The operator's stop: a provider stop is a checkpoint, and
 * the run it closes is the same one the idle sweep closes, so the pod's compute is billed once.
 */
export const sandboxSleeperOf = (args: {
  config: SandboxConfigSource
  sandbox: SandboxProvider | null
}): SandboxSleeper => ({
  sleep: async ({ sandboxSessionId }) => {
    const config = await args.config.read({ sessionId: sandboxSessionId })
    if (config.configured === false) {
      throw new SandboxNotConfiguredError(config.gap)
    }
    const { sandbox } = args
    if (sandbox === null) throw new SandboxNotConfiguredError(PLATFORM_CREDENTIAL_GAP)
    const target = { sandboxSessionId, credentials: config.credentials }
    await sandbox.stop({ target })
    await recordSandboxRunClose({ sessionId: sandboxSessionId })
  },
})

export type PodSleeperEnv = PodsEnv & SandboxProvidersEnv

export const podSleeperOf = (args: { env: PodSleeperEnv; db: Db }): SandboxSleeper =>
  sandboxSleeperOf({
    config: sandboxConfigSourceOf(args),
    sandbox: sandboxProviderOf(args),
  })
