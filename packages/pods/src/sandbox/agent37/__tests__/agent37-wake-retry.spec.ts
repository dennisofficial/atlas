import { describe, expect, it } from 'bun:test'

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { SandboxTarget } from '../../sandbox-provider'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import { Agent37Error, liveAgent37Client } from '../agent37-client'
import { Agent37SandboxProvider } from '../agent37-sandbox-provider'
import { wakeDetailOf, wakeProgressOf } from '../agent37-wake'

const TRY_AGAIN = { error: { code: 'try_again' } }

const answering = (answers: (call: number) => { status: number; body: unknown }) => {
  let calls = 0
  const fetchImpl = (async () => {
    calls += 1
    const answer = answers(calls)
    return new Response(JSON.stringify(answer.body), { status: answer.status })
  }) as unknown as typeof fetch
  return { fetchImpl, callsOf: () => calls }
}

const running = { id: 'ab12', status: 'running', url: 'https://ab12.agent37.app' }

describe('liveAgent37Client with retryUntil', () => {
  it('keeps retrying a 409 try_again past the attempt budget until the answer changes', async () => {
    const { fetchImpl, callsOf } = answering((call) =>
      call <= 30 ? { status: 409, body: TRY_AGAIN } : { status: 200, body: running },
    )
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 3, delayMs: 1 },
      retryUntil: new AbortController().signal,
    })

    const instance = await client.get({ id: 'ab12' })

    expect(instance.status).toBe('running')
    expect(callsOf()).toBe(31)
  })

  it('reports each retried answer', async () => {
    const { fetchImpl } = answering((call) =>
      call <= 2 ? { status: 503, body: {} } : { status: 200, body: running },
    )
    const reports: Array<{ attempt: number; status: number; code: string }> = []
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 1, delayMs: 1 },
      retryUntil: new AbortController().signal,
      onRetry: (report) => reports.push(report),
    })

    await client.get({ id: 'ab12' })

    expect(reports).toEqual([
      { attempt: 1, status: 503, code: 'unknown' },
      { attempt: 2, status: 503, code: 'unknown' },
    ])
  })

  it('stops retrying when the deadline aborts and throws the last Agent37 answer', async () => {
    const { fetchImpl, callsOf } = answering(() => ({ status: 409, body: TRY_AGAIN }))
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 3, delayMs: 2 },
      retryUntil: AbortSignal.timeout(40),
    })

    const failure = await client.get({ id: 'ab12' }).catch((error) => error)

    expect(failure).toBeInstanceOf(Agent37Error)
    expect(`${(failure as Agent37Error).status} ${(failure as Agent37Error).code}`).toBe(
      '409 try_again',
    )
    const calls = callsOf()
    expect(calls).toBeGreaterThan(3)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(callsOf()).toBe(calls)
  })

  it('fails at once on an answer that is not retryable', async () => {
    const { fetchImpl, callsOf } = answering(() => ({
      status: 409,
      body: { error: { code: 'instance_limit_reached' } },
    }))
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 3, delayMs: 1 },
      retryUntil: new AbortController().signal,
    })

    const failure = await client.get({ id: 'ab12' }).catch((error) => error)

    expect((failure as Agent37Error).code).toBe('instance_limit_reached')
    expect(callsOf()).toBe(1)
  })

  it('keeps the fixed attempt budget when no retryUntil is given', async () => {
    const { fetchImpl, callsOf } = answering(() => ({ status: 409, body: TRY_AGAIN }))
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 4, delayMs: 1 },
    })

    await client.get({ id: 'ab12' }).catch(() => undefined)

    expect(callsOf()).toBe(4)
  })
})

describe('wakeDetailOf', () => {
  it('names the instance, the elapsed time, the attempts and the last answer', () => {
    const progress = {
      instanceId: '6dg87v4hva',
      attempts: 51,
      stage: EWakeStage.Instance,
      last: { status: 409, code: 'try_again' },
    }

    expect(wakeDetailOf({ progress, elapsedMs: 300_400 })).toBe(
      'agent37 instance 6dg87v4hva, 300 s elapsed, 51 attempts, last 409 try_again',
    )
  })

  it('leaves out attempts when Agent37 never refused a call', () => {
    const progress = { ...wakeProgressOf(), instanceId: '6dg87v4hva' }

    expect(wakeDetailOf({ progress, elapsedMs: 12_000 })).toBe(
      'agent37 instance 6dg87v4hva, 12 s elapsed',
    )
  })
})

describe('Agent37SandboxProvider.wake while Agent37 answers try_again', () => {
  const TARGET: SandboxTarget = {
    sandboxSessionId: 'pod-1',
    credentials: { apiKey: 'sk_live_test' },
  }

  const providerOf = (args: { fetchImpl: typeof fetch; wakeDeadlineMs: number }) => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-bundle-'))
    const path = join(dir, 'daemon.js')
    writeFileSync(path, '// daemon bundle\n')
    const provider = new Agent37SandboxProvider({
      env: {
        apiKey: 'sk_live_test',
        template: 'atlas-sandbox@3',
        resources: { cpu: 2, memory: 4, disk: 20 },
      },
      daemonBundle: { path },
      daemonBundleUrl: 'https://api.byatlas.io/agent/daemon/bundle',
      daemonSecret: 'secret',
      fetch: args.fetchImpl,
      retry: { attempts: 2, delayMs: 2 },
      wakeDeadlineMs: args.wakeDeadlineMs,
      instances: {
        find: async () => 'inst-1',
        remember: async () => undefined,
        forget: async () => undefined,
        seedStatus: async () => undefined,
      },
    })
    return { provider, cleanup: () => rmSync(dir, { recursive: true }) }
  }

  it('retries past the exec attempt budget and reports the instance, attempts and last answer at the deadline', async () => {
    const { fetchImpl, callsOf } = answering(() => ({ status: 409, body: TRY_AGAIN }))
    const { provider, cleanup } = providerOf({ fetchImpl, wakeDeadlineMs: 120 })
    try {
      const failure = await provider
        .wake({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure.message).toMatch(
        /^the sandbox did not finish waking within 5 minutes \(agent37 instance inst-1, \d+ s elapsed, \d+ attempts, last 409 try_again\)\./,
      )
      expect(callsOf()).toBeGreaterThan(2)
      expect(failure).toBeInstanceOf(WakeFailedError)
      expect(failure.report).toMatchObject({
        reason: EWakeFailure.Deadline,
        stage: EWakeStage.Instance,
        instanceId: 'inst-1',
        lastStatus: 409,
        lastCode: 'try_again',
      })
      expect(failure.report.retries).toBeGreaterThan(2)
      expect(failure.report.elapsedMs).toBeGreaterThanOrEqual(100)
    } finally {
      cleanup()
    }
  }, 5_000)

  it('wakes once try_again clears after more answers than the exec attempt budget', async () => {
    const { fetchImpl, callsOf } = answering((call) => {
      if (call <= 6) return { status: 409, body: TRY_AGAIN }
      return { status: 200, body: { ...running, id: 'inst-1', status: 'running' } }
    })
    const { provider, cleanup } = providerOf({ fetchImpl, wakeDeadlineMs: 2_000 })
    try {
      const failure = await provider
        .wake({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure.message).not.toContain('did not finish waking')
      expect(callsOf()).toBeGreaterThan(6)
    } finally {
      cleanup()
    }
  }, 8_000)

  it('does not add a report to a wake the caller cancelled', async () => {
    const { fetchImpl } = answering(() => ({ status: 409, body: TRY_AGAIN }))
    const { provider, cleanup } = providerOf({ fetchImpl, wakeDeadlineMs: 5_000 })
    try {
      const caller = new AbortController()
      const waking = provider.wake({ target: TARGET, signal: caller.signal })
      setTimeout(() => caller.abort(), 20)

      await expect(waking).rejects.toThrow('waking the sandbox was cancelled')
    } finally {
      cleanup()
    }
  }, 5_000)
})

const TARGET: SandboxTarget = {
  sandboxSessionId: 'pod-1',
  credentials: { apiKey: 'sk_live_test' },
}

describe('Agent37SandboxProvider.wake stages while start answers try_again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-start-retry-'))
  const path = join(dir, 'daemon.js')
  writeFileSync(path, '// daemon bundle\n')

  const providerOf = (fetchImpl: typeof fetch) =>
    new Agent37SandboxProvider({
      env: {
        apiKey: 'sk_live_test',
        template: 'atlas-sandbox@3',
        resources: { cpu: 2, memory: 4, disk: 20 },
      },
      daemonBundle: { path },
      daemonBundleUrl: 'https://api.byatlas.io/agent/daemon/bundle',
      daemonSecret: 'secret',
      fetch: fetchImpl,
      retry: { attempts: 2, delayMs: 1 },
      instances: {
        find: async () => 'inst-1',
        remember: async () => undefined,
        forget: async () => undefined,
        seedStatus: async () => undefined,
      },
    })

  it('counts the start retries and reports the start call and running wait', async () => {
    let starts = 0
    let started = false
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      if (target.endsWith('/start')) {
        starts += 1
        if (starts <= 3)
          return new Response(JSON.stringify({ error: { code: 'try_again' } }), { status: 409 })
        started = true
        return new Response(JSON.stringify({ id: 'inst-1', status: 'starting' }), { status: 200 })
      }
      if (target.endsWith('/signed-url') && init?.method === 'POST') {
        return new Response(JSON.stringify({ url: 'https://inst-1-47300.agent37.app' }), {
          status: 200,
        })
      }
      const status = started ? 'running' : 'sleeping'
      return new Response(
        JSON.stringify({ id: 'inst-1', status, url: 'https://inst-1.agent37.app' }),
        { status: 200 },
      )
    }) as unknown as typeof fetch

    const endpoint = await providerOf(fetchImpl).wake({
      target: TARGET,
      signal: new AbortController().signal,
    })

    expect(endpoint.stages).toMatchObject({ startRetries: 3, retries: 3 })
    expect(endpoint.stages?.startCallMs).toBeGreaterThanOrEqual(0)
    expect(endpoint.stages?.runningWaitMs).toBeGreaterThanOrEqual(0)
  }, 8_000)
})
