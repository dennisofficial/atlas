import { describe, expect, it } from 'bun:test'

import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

import { sandboxWakeWatchOf } from '../sandbox-wake-watch'

const target = { sandboxSessionId: 'pod-1' } as unknown as SandboxTarget
const provider = { instanceIdOf: async () => 'inst-9' } as unknown as SandboxProvider

const watchOver = (endpoint: Promise<DaemonEndpoint>) =>
  sandboxWakeWatchOf({ providerName: 'agent37', provider, target, endpoint })

describe('sandboxWakeWatchOf', () => {
  it('is in flight until the wake resolves', async () => {
    let resolve: (endpoint: DaemonEndpoint) => void = () => undefined
    const watch = watchOver(new Promise((done) => (resolve = done)))
    expect(watch.inFlight()).toBe(true)
    resolve({} as DaemonEndpoint)
    await watch.settled
    expect(watch.inFlight()).toBe(false)
    expect(watch.provider).toBe('agent37')
    expect(await watch.instanceId()).toBe('inst-9')
  })

  it('settles, rather than rejects, when the wake fails', async () => {
    const watch = watchOver(Promise.reject(new Error('no capacity')))
    await watch.settled
    expect(watch.inFlight()).toBe(false)
  })
})
