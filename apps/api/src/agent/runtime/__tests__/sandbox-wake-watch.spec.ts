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
const START_MS = Date.parse('2026-12-01T09:00:00.000Z')

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
}

const never = (): Promise<DaemonEndpoint> => new Promise(() => undefined)

const watchOver = () => {
  const wakes = wakeTrackerOf()
  return { wakes, watch: sandboxWakeWatchOf({ provider, target, wakes }) }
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
    wakes.track({
      wake: new Promise((done) => (resolve = done)),
      startedAtMs: START_MS,
    })
    expect(watch.lastWake()).toBe(ELastWake.Pending)
    resolve({} as DaemonEndpoint)
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Ok)
  })

  it('reports a failed wake without an unhandled rejection', async () => {
    const { wakes, watch } = watchOver()
    wakes.track({ wake: Promise.reject(new Error('no capacity')), startedAtMs: START_MS })
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Failed)
  })

  it('follows the latest wake, so a re-wake after a failure reads pending then ok', async () => {
    const { wakes, watch } = watchOver()
    wakes.track({ wake: Promise.reject(new Error('no capacity')), startedAtMs: START_MS })
    await settle()
    let resolve: (endpoint: DaemonEndpoint) => void = () => undefined
    wakes.track({
      wake: new Promise((done) => (resolve = done)),
      startedAtMs: START_MS + 90_000,
    })
    expect(watch.lastWake()).toBe(ELastWake.Pending)
    resolve({} as DaemonEndpoint)
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Ok)
  })

  it('ignores a stale wake that settles after a newer one started', async () => {
    const { wakes, watch } = watchOver()
    let failOld: (error: Error) => void = () => undefined
    wakes.track({
      wake: new Promise((_, reject) => (failOld = reject)),
      startedAtMs: START_MS,
    })
    wakes.track({ wake: Promise.resolve({} as DaemonEndpoint), startedAtMs: START_MS + 90_000 })
    await settle()
    failOld(new Error('late'))
    await settle()
    expect(watch.lastWake()).toBe(ELastWake.Ok)
  })

  it('reports no wake start before the first wake, then the current wake start', () => {
    const { wakes, watch } = watchOver()
    expect(watch.wakeStartedAtMs()).toBeUndefined()
    wakes.track({ wake: never(), startedAtMs: START_MS })
    expect(watch.wakeStartedAtMs()).toBe(START_MS)
  })

  it('moves the wake start with a re-wake, so a later attempt measures from itself', () => {
    const { wakes, watch } = watchOver()
    wakes.track({ wake: never(), startedAtMs: START_MS })
    wakes.track({ wake: never(), startedAtMs: START_MS + 120_000 })
    expect(watch.wakeStartedAtMs()).toBe(START_MS + 120_000)
  })
})
