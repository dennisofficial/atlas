import type { PodShape } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'

import type { PodsEnv } from '../env'

import type { SandboxConfigSource } from '../config/sandbox-config'
import { sandboxConfigSourceOf } from '../config/sandbox-config'
import { PLATFORM_CREDENTIAL_GAP } from '../config/platform-credentials'
import { SandboxNotConfiguredError } from '../runtime/sandbox-not-configured-error'
import type { PodResizeOutcome, SandboxProvider } from './sandbox-provider'
import { sandboxProviderOf, type SandboxProvidersEnv } from './sandbox-providers'
import { recordSandboxRunClose } from './sandbox-runs'

export type SandboxResizer = {
  resize(args: {
    sandboxSessionId: string
    shape: PodShape
    diskGb?: number | undefined
  }): Promise<PodResizeOutcome>
}

export const sandboxResizerOf = (args: {
  config: SandboxConfigSource
  sandbox: SandboxProvider | null
}): SandboxResizer => ({
  resize: async ({ sandboxSessionId, shape, diskGb }) => {
    const config = await args.config.read({ sessionId: sandboxSessionId })
    if (config.configured === false) {
      throw new SandboxNotConfiguredError(config.gap)
    }
    const { sandbox } = args
    if (sandbox === null) throw new SandboxNotConfiguredError(PLATFORM_CREDENTIAL_GAP)
    const target = { sandboxSessionId, credentials: config.credentials }
    await recordSandboxRunClose({ sessionId: sandboxSessionId })
    return await sandbox.resize({
      target,
      shape,
      ...(diskGb === undefined ? {} : { diskGb }),
    })
  },
})

export type PodResizerEnv = PodsEnv & SandboxProvidersEnv

export const podResizerOf = (args: { env: PodResizerEnv; db: Db }): SandboxResizer =>
  sandboxResizerOf({
    config: sandboxConfigSourceOf(args),
    sandbox: sandboxProviderOf(args),
  })
