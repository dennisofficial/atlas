import { describe, expect, it } from 'bun:test'

import { ELastWake } from '@dltech/atlas-host'
import type {
  DaemonEndpoint,
  SandboxProvider,
  SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

import { sandboxWakeWatchOf, wakeTrackerOf } from '../sandbox-wake-watch'

const target = { sandboxSessionId: 'pod-1' } as unknown as SandboxTarget
const provider = { instanceIdOf: async () => 'inst-9' } as unknown as SandboxProvider

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
}

const watchOver = () => {
  const wakes = wakeTrackerOf()
  return { wakes, watch: sandboxWakeWatchOf({ providerName: 'agent37', provider, target, wakes }) }
}

describe('sandboxWakeWatchOf', () => {
  it('reports the provider and the instance id', async () => {
    const { watch } = watchOver()
    expect(watch.provider).toBe('agent37')
    expect(await watch.instanceId()).toBe('inst-9')
  })

  it('is pending until a wake is tracked and settles ok', async () => {
    const { wakes, watch } = watchOver()
    expect(watch.lastWake()).toBe(ELastWake.Pending)
    let resolve: (endpoint: DaemonEndpoint) => void = () => undefined
    wakes.track(new Promise((done) => (resolve = done)))
    expect(watch.lastWake()).toBe(ELastWake.Pending)
    resolve({} as DaemonEndpoint)
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Ok)
  })

  it('reports a failed wake without an unhandled rejection', async () => {
    const { wakes, watch } = watchOver()
    wakes.track(Promise.reject(new Error('no capacity')))
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Failed)
  })

  it('follows the latest wake, so a re-wake after a failure reads pending then ok', async () => {
    const { wakes, watch } = watchOver()
    wakes.track(Promise.reject(new Error('no capacity')))
    await settle()
    let resolve: (endpoint: DaemonEndpoint) => void = () => undefined
    wakes.track(new Promise((done) => (resolve = done)))
    expect(watch.lastWake()).toBe(ELastWake.Pending)
    resolve({} as DaemonEndpoint)
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Ok)
  })

  it('ignores a stale wake that settles after a newer one started', async () => {
    const { wakes, watch } = watchOver()
    let failOld: (error: Error) => void = () => undefined
    wakes.track(new Promise((_, reject) => (failOld = reject)))
    wakes.track(Promise.resolve({} as DaemonEndpoint))
    await settle()
    failOld(new Error('late'))
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Ok)
  })
})
