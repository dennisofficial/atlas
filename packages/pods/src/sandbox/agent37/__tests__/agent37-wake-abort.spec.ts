import { describe, expect, it } from 'bun:test'

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { SandboxTarget } from '../../sandbox-provider'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import {
  Agent37Error,
  type Agent37Answer,
  type Agent37Client,
  type Agent37Health,
  type Agent37Status,
} from '../agent37-client'
import { waitForAgent37Daemon, waitForAgent37Instance } from '../agent37-daemon'
import { repairAgent37IfWedged, settleAgent37Instance } from '../agent37-lifecycle'
import { Agent37SandboxProvider } from '../agent37-sandbox-provider'

const HEALTHY: Agent37Health = {
  running: true,
  restart_count: 0,
  exit_code: null,
  oom_suspected: false,
}

const TARGET: SandboxTarget = {
  sandboxSessionId: 'pod-1',
  credentials: { apiKey: 'sk_live_test' },
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const countingClient = (args: {
  status: Agent37Status
  probe?: Agent37Answer
  health?: () => Agent37Health
}) => {
  const calls = { get: 0, probe: 0, logs: 0, update: 0 }
  const client: Agent37Client = {
    create: async () => ({ id: 'inst-1', status: args.status, url: '' }),
    get: async ({ id }) => {
      calls.get += 1
      return { id, status: args.status, url: `https://${id}.agent37.app` }
    },
    list: async () => ({ data: [] }),
    remove: async () => undefined,
    sleep: async () => undefined,
    start: async ({ id }) => ({ id, status: args.status }),
    resize: async ({ id }) => ({ id, status: args.status, url: '' }),
    update: async ({ id }) => {
      calls.update += 1
      return { id, status: 'updating' }
    },
    edit: async ({ id, metadata }) => ({ id, status: args.status, url: '', metadata }),
    logs: async () => {
      calls.logs += 1
      return { logs: '', truncated: false, health: args.health?.() ?? HEALTHY, fetched_at: 0 }
    },
    exec: async () => ({ exit_code: 0, stdout: '', stderr: '', truncated: false }),
    probe: async () => {
      calls.probe += 1
      return args.probe ?? { status: 0, body: '' }
    },
    signedUrl: async ({ id, port }) => `https://${id}-${port}.agent37.app/?a37_token=a37`,
    usage: async () => ({ from: '', to: '' }),
    metrics: async () => ({
      series: {},
      limits: { cpu_cores: 0, memory_bytes: 0, disk_bytes: 0 },
      hours: 1,
      step_seconds: 60,
      fetched_at: 0,
    }),
    events: async () => ({ from: '', to: '', events: [] }),
  }
  return { client, calls }
}

const abortedAfter = (ms: number): AbortSignal => AbortSignal.timeout(ms)

describe('agent37 waits stop polling once their signal aborts', () => {
  it('stops settling an instance that stays updating', async () => {
    const { client, calls } = countingClient({ status: 'updating' })

    await expect(
      settleAgent37Instance({ client, id: 'inst-1', pollMs: 5, signal: abortedAfter(20) }),
    ).rejects.toThrow()
    const reads = calls.get
    await pause(50)

    expect(calls.get).toBe(reads)
  })

  it('stops waiting for an instance that never reaches running', async () => {
    const { client, calls } = countingClient({ status: 'starting' })
    const controller = new AbortController()
    const waiting = waitForAgent37Instance({
      client,
      instanceId: 'inst-1',
      signal: controller.signal,
    })
    controller.abort()

    await expect(waiting).rejects.toThrow()
    expect(calls.get).toBe(1)
  })

  it('stops probing a daemon that never answers', async () => {
    const { client, calls } = countingClient({ status: 'running' })

    await expect(
      waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: 'v1', url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        pollMs: 5,
        signal: abortedAfter(20),
      }),
    ).rejects.toThrow()
    const probes = calls.probe
    await pause(50)

    expect(calls.probe).toBe(probes)
  })

  it('stops a repair that waits for a reset container to run', async () => {
    const { client, calls } = countingClient({
      status: 'running',
      health: () => ({ ...HEALTHY, running: false, restart_count: 5 }),
    })

    await expect(
      repairAgent37IfWedged({ client, id: 'inst-1', pollMs: 5, signal: abortedAfter(20) }),
    ).rejects.toThrow()
    const reads = calls.logs
    await pause(50)

    expect(calls.update).toBe(1)
    expect(calls.logs).toBe(reads)
  })

  it('makes no call at all when the signal is already aborted', async () => {
    const { client, calls } = countingClient({ status: 'updating' })

    await expect(
      settleAgent37Instance({ client, id: 'inst-1', signal: AbortSignal.abort() }),
    ).rejects.toThrow()

    expect(calls.get).toBe(0)
  })
})

const providerOf = (args: {
  client: Agent37Client
  daemonDeadlineMs?: number
  stored?: string | null
}) => {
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
    client: args.client,
    ...(args.daemonDeadlineMs === undefined ? {} : { daemonDeadlineMs: args.daemonDeadlineMs }),
    instances: {
      find: async () => (args.stored === undefined ? 'inst-1' : args.stored),
      remember: async () => undefined,
      forget: async () => undefined,
      seedStatus: async () => undefined,
    },
  })
  return { provider, cleanup: () => rmSync(dir, { recursive: true }) }
}

describe('Agent37SandboxProvider.wake with no deadline of its own', () => {
  it('keeps reading an instance stuck in a host move until the caller stops it', async () => {
    const { client, calls } = countingClient({ status: 'updating' })
    const { provider, cleanup } = providerOf({ client })
    try {
      const caller = new AbortController()
      const waking = provider.wake({ target: TARGET, signal: caller.signal })
      await pause(2_000)
      const reads = calls.get
      expect(reads).toBeGreaterThan(2)
      caller.abort()

      await expect(waking).rejects.toThrow('waking the sandbox was cancelled')
      await pause(200)

      expect(calls.get).toBe(reads)
    } finally {
      cleanup()
    }
  }, 5_000)

  it('fails a wake whose daemon does not answer before the daemon deadline', async () => {
    const { client } = countingClient({ status: 'running' })
    const silent: Agent37Client = { ...client, probe: () => new Promise<Agent37Answer>(() => {}) }
    const { provider, cleanup } = providerOf({ client: silent, daemonDeadlineMs: 30, stored: null })
    try {
      const failure = await provider
        .wake({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure).toBeInstanceOf(WakeFailedError)
      expect(failure.message).toContain(
        'Agent37 reports the pod running, but the Atlas daemon in it did not answer within 2 minutes',
      )
      expect(failure.report).toMatchObject({
        reason: EWakeFailure.Deadline,
        stage: EWakeStage.Daemon,
      })
    } finally {
      cleanup()
    }
  }, 5_000)

  it('stops probing a daemon that the router cannot reach yet', async () => {
    const { client, calls } = countingClient({ status: 'running' })
    const { provider, cleanup } = providerOf({ client, daemonDeadlineMs: 50 })
    try {
      await expect(
        provider.verifyDaemon({ target: TARGET, signal: new AbortController().signal }),
      ).rejects.toThrow()
      const probes = calls.probe
      await pause(1_200)

      expect(calls.probe).toBe(probes)
    } finally {
      cleanup()
    }
  }, 5_000)
})

describe('Agent37SandboxProvider.wake over reads that report a per-instance truth', () => {
  it('fails a wake at once on a start refusal the account cannot change', async () => {
    const { client } = countingClient({ status: 'sleeping' })
    let starts = 0
    const refused: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        throw new Agent37Error({ status: 409, code: 'capacity_unavailable', retryable: false })
      },
    }
    const { provider, cleanup } = providerOf({ client: refused })
    try {
      const failure = await provider
        .wake({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure).toBeInstanceOf(WakeFailedError)
      expect(failure.message).toContain(
        'Agent37 has no capacity for this sandbox right now. Retry in a minute',
      )
      expect(starts).toBe(1)
    } finally {
      cleanup()
    }
  }, 5_000)

  it('fails a created instance that Agent37 reports as failed', async () => {
    const { client } = countingClient({ status: 'failed' })
    const { provider, cleanup } = providerOf({ client, stored: null })
    try {
      const failure = await provider
        .wake({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure).toBeInstanceOf(WakeFailedError)
      expect(failure.report).toMatchObject({
        reason: EWakeFailure.Provider,
        stage: EWakeStage.Instance,
      })
    } finally {
      cleanup()
    }
  }, 5_000)

  it('fails a created instance that Agent37 put back to sleep with a fresh reason', async () => {
    const sleptAt = Math.floor(Date.now() / 1000)
    const { client } = countingClient({ status: 'provisioning' })
    const asleep: Agent37Client = {
      ...client,
      get: async ({ id }) => ({
        id,
        status: 'sleeping',
        url: `https://${id}.agent37.app`,
        slept_at: sleptAt,
        status_reason: {
          code: 'timeout',
          message: 'The operation timed out before the instance was ready',
          operation: 'start',
          at: sleptAt + 60,
        },
      }),
    }
    const { provider, cleanup } = providerOf({ client: asleep, stored: null })
    try {
      const failure = await provider
        .wake({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure).toBeInstanceOf(WakeFailedError)
      expect(failure.message).toContain('Agent37 could not start this sandbox')
      expect(failure.report).toMatchObject({ reason: EWakeFailure.Provider })
    } finally {
      cleanup()
    }
  }, 5_000)

  it('gives a resumed pod the same daemon deadline and the daemon message', async () => {
    const { client } = countingClient({ status: 'running' })
    const silent: Agent37Client = { ...client, probe: () => new Promise<Agent37Answer>(() => {}) }
    const { provider, cleanup } = providerOf({ client: silent, daemonDeadlineMs: 30 })
    try {
      const endpoint = await provider.wake({
        target: TARGET,
        signal: new AbortController().signal,
      })
      expect(endpoint.daemonVersionDeferred).toBe(true)

      const failure = await provider
        .verifyDaemon({ target: TARGET, signal: new AbortController().signal })
        .catch((error) => error)

      expect(failure).toBeInstanceOf(WakeFailedError)
      expect(failure.report).toMatchObject({
        reason: EWakeFailure.Deadline,
        stage: EWakeStage.Daemon,
      })
      expect(failure.message).toContain(
        'Agent37 reports the pod running, but the Atlas daemon in it did not answer within 2 minutes',
      )
    } finally {
      cleanup()
    }
  }, 5_000)
})
