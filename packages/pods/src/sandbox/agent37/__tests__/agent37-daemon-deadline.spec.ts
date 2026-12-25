import { describe, expect, it, setSystemTime } from 'bun:test'

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { withinDeadline } from '../../wake-deadline'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import { liveAgent37Client } from '../agent37-client'
import { repairAgent37IfWedged } from '../agent37-lifecycle'
import { Agent37SandboxProvider } from '../agent37-sandbox-provider'

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const answeringUnavailable = () => {
  let calls = 0
  const third = Promise.withResolvers<void>()
  const fetchImpl = (async () => {
    calls += 1
    if (calls === 3) third.resolve()
    return new Response(JSON.stringify({ error: 'service unavailable' }), { status: 503 })
  }) as unknown as typeof fetch
  return { fetchImpl, callsOf: () => calls, thirdCall: third.promise }
}

const settledWithin = async (args: {
  work: Promise<unknown> | undefined
  ms: number
}): Promise<boolean> => {
  if (args.work === undefined) return false
  return await Promise.race([
    args.work.then(
      () => true,
      () => true,
    ),
    pause(args.ms).then(() => false),
  ])
}

describe('daemon work past its deadline', () => {
  it('stops the log retries at the daemon deadline and settles the losing work', async () => {
    const owner = new AbortController()
    const { fetchImpl, callsOf, thirdCall } = answeringUnavailable()
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 1, delayMs: 1 },
      retryUntil: owner.signal,
    })
    let daemonWork: Promise<boolean> | undefined
    try {
      const failure = await withinDeadline({
        work: (signal, hold) => {
          void hold(thirdCall)
          daemonWork = repairAgent37IfWedged({ client, id: 'inst-1', signal })
          return daemonWork
        },
        ms: 30,
        onDeadline: () => new Error('daemon deadline'),
      }).catch((error: unknown) => error)

      expect((failure as Error).message).toBe('daemon deadline')
      const requests = callsOf()
      expect(requests).toBeGreaterThan(2)
      expect(await settledWithin({ work: daemonWork, ms: 500 })).toBe(true)
      await pause(100)
      expect(callsOf()).toBe(requests)
    } finally {
      owner.abort()
    }
  })
})

describe('daemon deadline held while Agent37 works on the pod', () => {
  it('does not run while a held wait is in progress', async () => {
    const answer = await withinDeadline({
      work: async (_signal, hold) => {
        await hold(pause(80))
        return 'answered'
      },
      ms: 30,
      onDeadline: () => new Error('daemon deadline'),
    })

    expect(answer).toBe('answered')
  })

  it('runs again in full once the held wait ends', async () => {
    const startedAt = performance.now()
    const failure = await withinDeadline({
      work: async (_signal, hold) => {
        await hold(pause(60))
        return await new Promise<never>(() => undefined)
      },
      ms: 30,
      onDeadline: () => new Error('daemon deadline'),
    }).catch((error: unknown) => error)

    expect((failure as Error).message).toBe('daemon deadline')
    expect(performance.now() - startedAt).toBeGreaterThanOrEqual(85)
  })
})

const gatewayDownProviderOf = () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-bundle-'))
  const path = join(dir, 'daemon.js')
  writeFileSync(path, '// daemon bundle\n')
  const startAt = Date.now()
  const calls = { probe: 0, logs: 0, get: 0 }
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input)
    if (url.endsWith('/logs')) {
      calls.logs += 1
      return new Response('<html>Bad Gateway</html>', { status: 502 })
    }
    if (url.includes('.agent37.app')) {
      calls.probe += 1
      setSystemTime(new Date(startAt + calls.probe * 31_000))
      return new Response('', { status: 502 })
    }
    calls.get += 1
    return Response.json({ id: 'inst-1', status: 'running', url: '' })
  }) as unknown as typeof fetch
  const provider = new Agent37SandboxProvider({
    env: {
      apiKey: 'sk_live_test',
      template: 'atlas-sandbox@3',
      resources: { cpu: 2, memory: 4, disk: 20 },
    },
    daemonBundle: { path },
    daemonBundleUrl: 'https://api.byatlas.io/agent/daemon/bundle',
    daemonSecret: 'secret',
    fetch: fetchImpl,
    retry: { attempts: 1, delayMs: 1 },
    daemonDeadlineMs: 150,
    instances: {
      find: async () => 'inst-1',
      remember: async () => undefined,
      forget: async () => undefined,
      seedStatus: async () => undefined,
    },
  })
  return { provider, calls, cleanup: () => rmSync(dir, { recursive: true }) }
}

describe('daemon deadline over a repair of a pod Agent37 reports running', () => {
  it('fires while the health read keeps answering 502', async () => {
    const { provider, calls, cleanup } = gatewayDownProviderOf()
    try {
      const failure = await provider
        .verifyDaemon({
          target: { sandboxSessionId: 'pod-1', credentials: { apiKey: 'sk_live_test' } },
          signal: new AbortController().signal,
        })
        .catch((error: unknown) => error)

      expect(failure).toBeInstanceOf(WakeFailedError)
      expect((failure as WakeFailedError).report).toMatchObject({
        reason: EWakeFailure.Deadline,
        stage: EWakeStage.Daemon,
      })
      expect(calls.logs).toBeGreaterThan(1)
    } finally {
      setSystemTime()
      cleanup()
    }
  }, 5_000)
})
