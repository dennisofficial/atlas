import type { PodShape } from '@dltech/atlas-core'
import { ESandboxProvider } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import type { SandboxConfig, SandboxConfigSource } from '../../config/sandbox-config'
import { SandboxNotConfiguredError } from '../../runtime/sandbox-not-configured-error'
import { sandboxRegistryOf } from '../provider-registry'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox-provider'
import { sandboxResizerOf, type SandboxResizer } from '../sandbox-resizer'

const SHAPE_4: PodShape = { vcpus: 4, memoryGb: 8 }

const AGENT37_CONFIG: SandboxConfig = {
  configured: true,
  provider: ESandboxProvider.Agent37,
  credentials: { provider: ESandboxProvider.Agent37, apiKey: 'a37-platform-key' },
}

const sourceOf = (sandbox: SandboxConfig): SandboxConfigSource => ({
  read: async () => sandbox,
})

class RecordingSandbox extends SandboxProvider {
  readonly resizes: { target: SandboxTarget; shape: PodShape }[] = []

  async wake(_args: { target: SandboxTarget; signal: AbortSignal }): Promise<DaemonEndpoint> {
    throw new Error('a resize never wakes')
  }

  async stop(_args: { target: SandboxTarget }): Promise<void> {}

  async keepAlive(_args: { target: SandboxTarget; until: number }): Promise<void> {}

  async resize(args: { target: SandboxTarget; shape: PodShape }): Promise<PodResizeOutcome> {
    this.resizes.push(args)
    return 'restarted'
  }

  async delete(_args: { target: SandboxTarget }): Promise<void> {}

  async list(_args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    return []
  }
}

const setup = (sandbox: SandboxConfig) => {
  const agent37 = new RecordingSandbox()
  const resizer: SandboxResizer = sandboxResizerOf({
    config: sourceOf(sandbox),
    sandbox: sandboxRegistryOf(new Map([[ESandboxProvider.Agent37, agent37]])),
  })
  return { agent37, resizer }
}

describe('sandboxResizerOf', () => {
  it('refuses a pod whose provider is not configured', async () => {
    const { agent37, resizer } = setup({
      configured: false,
      provider: ESandboxProvider.Agent37,
      gap: 'byok-retired',
    })

    await expect(
      resizer.resize({ sandboxSessionId: 's-1', shape: SHAPE_4 }),
    ).rejects.toBeInstanceOf(SandboxNotConfiguredError)
    expect(agent37.resizes).toEqual([])
  })

  it('resizes a session through the agent37 adapter with the platform credential', async () => {
    const { agent37, resizer } = setup(AGENT37_CONFIG)

    await resizer.resize({ sandboxSessionId: 's-1', shape: SHAPE_4 })

    expect(agent37.resizes).toEqual([
      {
        target: {
          sandboxSessionId: 's-1',
          credentials: { provider: ESandboxProvider.Agent37, apiKey: 'a37-platform-key' },
        },
        shape: SHAPE_4,
      },
    ])
  })

  it('passes a disk grow through to the adapter', async () => {
    const { agent37, resizer } = setup(AGENT37_CONFIG)

    await resizer.resize({ sandboxSessionId: 's-1', shape: SHAPE_4, diskGb: 60 })

    expect(agent37.resizes).toHaveLength(1)
  })
})
