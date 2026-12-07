import { describe, expect, it } from 'bun:test'
import { KEEP_WARM_AFTER_MS, type KeepWarmSession } from '../pod-keep-warm'
import { runPodKeepWarm, type KeepWarmDeps } from '../pod-keep-warm-run'

const NOW = new Date(100 * KEEP_WARM_AFTER_MS)

const sleepingPod = (name: string) => ({
  instance: {
    id: `inst-${name}`,
    status: 'sleeping',
    sleptAtMs: NOW.getTime() - KEEP_WARM_AFTER_MS,
    podSessionId: `pod-${name}`,
  },
  session: {
    sessionId: `pod-${name}`,
    podSessionId: `pod-${name}`,
    sandboxInstanceId: `inst-${name}`,
    live: true,
    nextInboxId: 1,
    lease: null,
  } satisfies KeepWarmSession,
})

const fakeDeps = (args: {
  pods: ReturnType<typeof sleepingPod>[]
  wakeFails?: ReadonlySet<string>
  hostTakes?: ReadonlySet<string>
  settleFails?: boolean
  wakeTakesMs?: number
}) => {
  const calls: string[] = []
  const lines: string[] = []
  const sessionReads: (readonly string[])[] = []
  let clockMs = 0
  const deps: KeepWarmDeps = {
    instances: async () => args.pods.map((pod) => pod.instance),
    sessions: async ({ podSessionIds }) => {
      sessionReads.push(podSessionIds)
      return args.pods
        .map((pod) => pod.session)
        .filter((session) => podSessionIds.includes(session.podSessionId))
    },
    wake: async ({ instanceId }) => {
      calls.push(`wake ${instanceId}`)
      clockMs += args.wakeTakesMs ?? 0
      if (args.wakeFails?.has(instanceId)) throw new Error('wake budget spent')
    },
    pause: async ({ ms }) => {
      calls.push(`pause ${ms}`)
    },
    sleepIfIdle: async ({ target }) => {
      calls.push(`sleep ${target.instanceId}`)
      return !args.hostTakes?.has(target.instanceId)
    },
    settled: async ({ target }) => {
      calls.push(`settled ${target.instanceId}`)
      if (args.settleFails === true) throw new Error('mirror refused')
    },
    nowMs: () => clockMs,
    log: (line) => {
      lines.push(line)
    },
  }
  return { deps, calls, lines, sessionReads }
}

describe('runPodKeepWarm', () => {
  it('wakes a target, holds it 30 s, sleeps it under the fence, then mirrors the sleep', async () => {
    const fake = fakeDeps({ pods: [sleepingPod('a')] })
    const summary = await runPodKeepWarm({ deps: fake.deps, now: NOW })
    expect(fake.calls).toEqual(['wake inst-a', 'pause 30000', 'sleep inst-a', 'settled inst-a'])
    expect(summary).toEqual({ candidates: 1, warmed: 1, kept: 0, deferred: 0, failed: [] })
    expect(fake.lines.some((line) => line.includes('inst-a') && line.includes('warmed'))).toBe(true)
  })

  it('leaves a pod awake and unmirrored when a host took it during the hold', async () => {
    const fake = fakeDeps({ pods: [sleepingPod('a')], hostTakes: new Set(['inst-a']) })
    const summary = await runPodKeepWarm({ deps: fake.deps, now: NOW })
    expect(summary).toEqual({ candidates: 1, warmed: 0, kept: 1, deferred: 0, failed: [] })
    expect(fake.calls).not.toContain('settled inst-a')
    expect(fake.lines.some((line) => line.includes('a host took pod-a, left awake'))).toBe(true)
  })

  it('keeps a warmed outcome when mirroring the sleep throws', async () => {
    const fake = fakeDeps({ pods: [sleepingPod('a')], settleFails: true })
    const summary = await runPodKeepWarm({ deps: fake.deps, now: NOW })
    expect(summary).toEqual({ candidates: 1, warmed: 1, kept: 0, deferred: 0, failed: [] })
    expect(fake.lines.some((line) => line.includes('mirror refused'))).toBe(true)
  })

  it('records a failed wake and still warms the other pods', async () => {
    const fake = fakeDeps({
      pods: [sleepingPod('a'), sleepingPod('b'), sleepingPod('c')],
      wakeFails: new Set(['inst-b']),
      hostTakes: new Set(['inst-c']),
    })
    const summary = await runPodKeepWarm({ deps: fake.deps, now: NOW, concurrency: 1 })
    expect(summary).toEqual({ candidates: 3, warmed: 1, kept: 1, deferred: 0, failed: ['inst-b'] })
    expect(fake.calls).not.toContain('sleep inst-b')
    expect(fake.calls).not.toContain('settled inst-b')
    expect(fake.calls).toContain('sleep inst-c')
    expect(
      fake.lines.some((line) => line.includes('inst-b') && line.includes('wake budget spent')),
    ).toBe(true)
    expect(fake.lines.at(-1)).toContain('1 warmed, 1 kept, 1 failed')
  })

  it('starts no new target once the run budget is spent', async () => {
    const fake = fakeDeps({
      pods: [sleepingPod('a'), sleepingPod('b'), sleepingPod('c')],
      wakeTakesMs: 600,
    })
    const summary = await runPodKeepWarm({
      deps: fake.deps,
      now: NOW,
      concurrency: 1,
      budgetMs: 1000,
    })
    expect(fake.calls.filter((call) => call.startsWith('wake'))).toEqual([
      'wake inst-a',
      'wake inst-b',
    ])
    expect(summary).toEqual({ candidates: 3, warmed: 2, kept: 0, deferred: 1, failed: [] })
    expect(fake.lines.some((line) => line.includes('1 pods left for the next run'))).toBe(true)
  })

  it('wakes nothing when no pod qualifies', async () => {
    const young = sleepingPod('a')
    const fake = fakeDeps({
      pods: [{ ...young, instance: { ...young.instance, sleptAtMs: NOW.getTime() - 1000 } }],
    })
    const summary = await runPodKeepWarm({ deps: fake.deps, now: NOW })
    expect(fake.calls).toEqual([])
    expect(summary).toEqual({ candidates: 0, warmed: 0, kept: 0, deferred: 0, failed: [] })
  })

  it('reads no sessions when no instance sleeps', async () => {
    const pod = sleepingPod('a')
    const fake = fakeDeps({ pods: [{ ...pod, instance: { ...pod.instance, status: 'running' } }] })
    await runPodKeepWarm({ deps: fake.deps, now: NOW })
    expect(fake.sessionReads).toEqual([])
    expect(fake.calls).toEqual([])
  })
})
