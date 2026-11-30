import type { PodShape } from '@dltech/atlas-core'
import { ESandboxProvider } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { SandboxProviderUnavailableError, sandboxRegistryOf } from '../provider-registry'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox-provider'

class StubSandbox extends SandboxProvider {
  async wake(_args: { target: SandboxTarget; signal: AbortSignal }): Promise<DaemonEndpoint> {
    return { url: 'ws://stub', token: 't', sandboxName: 'n' }
  }

  async stop(_args: { target: SandboxTarget }): Promise<void> {}

  async keepAlive(_args: { target: SandboxTarget; until: number }): Promise<void> {}

  async resize(_args: { target: SandboxTarget; shape: PodShape }): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(_args: { target: SandboxTarget }): Promise<void> {}

  async list(_args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    return []
  }
}

describe('sandboxRegistryOf', () => {
  it('answers the adapter registered for the pinned provider', () => {
    const agent37 = new StubSandbox()
    const registry = sandboxRegistryOf(new Map([[ESandboxProvider.Agent37, agent37]]))
    expect(registry.for(ESandboxProvider.Agent37)).toBe(agent37)
  })

  it('throws a named error for a provider with no adapter instead of falling back', () => {
    const registry = sandboxRegistryOf(new Map())
    const failure = (() => {
      try {
        registry.for(ESandboxProvider.Agent37)
        return undefined
      } catch (error) {
        return error
      }
    })()
    expect(failure).toBeInstanceOf(SandboxProviderUnavailableError)
    expect((failure as SandboxProviderUnavailableError).code).toBe('SANDBOX_PROVIDER_UNAVAILABLE')
    expect((failure as Error).message).toContain(ESandboxProvider.Agent37)
  })
})
