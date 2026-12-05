import { describe, expect, it, setSystemTime } from 'bun:test'

import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type {
  Agent37Answer,
  Agent37Client,
  Agent37ExecArgs,
  Agent37Instance,
  Agent37Status,
} from '../agent37-client'
import {
  agent37BundleVersionOf,
  waitForAgent37Daemon,
  waitForAgent37Instance,
} from '../agent37-daemon'
import { agent37WakeFailureOf } from '../agent37-provider-failure'
import { EWakeFailure, WakeFailedError } from '../../wake-failure'

const INSTANCE: Agent37Instance = {
  id: 'inst-1',
  status: 'running',
  url: 'https://inst-1.agent37.app',
}

const bundleOf = (
  content = '// daemon bundle\n',
): { path: string; version: string; cleanup: () => void } => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-bundle-'))
  const path = join(dir, 'daemon.js')
  writeFileSync(path, content)
  return {
    path,
    version: createHash('sha256').update(content).digest('hex'),
    cleanup: () => rmSync(dir, { recursive: true }),
  }
}

type ProbeArgs = {
  id: string
  port: number
  path?: string
  method?: 'GET' | 'POST'
  authorization?: string
  body?: string
}

const clientOf = (args: {
  versions: (probe: ProbeArgs) => Agent37Answer
  status?: () => Agent37Status
}): { client: Agent37Client; execs: Agent37ExecArgs[]; probes: ProbeArgs[] } => {
  const execs: Agent37ExecArgs[] = []
  const probes: ProbeArgs[] = []
  const client: Agent37Client = {
    create: async () => INSTANCE,
    get: async () => ({ ...INSTANCE, status: args.status?.() ?? 'running' }),
    list: async () => ({ data: [] }),
    remove: async () => undefined,
    sleep: async () => undefined,
    start: async ({ id }) => ({ id, status: 'running' }),
    resize: async ({ id }) => ({ ...INSTANCE, id }),
    update: async ({ id }) => ({ id, status: 'updating' }),
    edit: async ({ id, metadata }) => ({
      id,
      status: 'running',
      url: `https://${id}.agent37.app`,
      metadata,
    }),
    logs: async () => ({
      logs: '',
      truncated: false,
      health: { running: true, restart_count: 0, exit_code: null, oom_suspected: false },
      fetched_at: 0,
    }),
    exec: async (body) => {
      execs.push(body)
      return { exit_code: 0, stdout: '', stderr: '', truncated: false }
    },
    probe: async (probe) => {
      probes.push(probe)
      return args.versions(probe)
    },
    signedUrl: async () => 'https://inst-1-47300.agent37.app/?a37_token=t',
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
  return { client, execs, probes }
}

describe('agent37BundleVersionOf', () => {
  it('hashes the bundle the api serves, which the sandbox boot loop recomputes', async () => {
    const bundle = bundleOf()
    try {
      expect(await agent37BundleVersionOf(bundle.path)).toBe(bundle.version)
    } finally {
      bundle.cleanup()
    }
  })
})

describe('waitForAgent37Instance', () => {
  it('waits for the running status without an exec', async () => {
    let calls = 0
    const { client, execs } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        calls += 1
        return calls < 2 ? 'starting' : 'running'
      },
    })
    await waitForAgent37Instance({ client, instanceId: 'inst-1', budgetMs: 10_000 })
    expect(execs).toHaveLength(0)
  })

  it('fails when the instance stops before it runs', async () => {
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => 'stopped',
    })
    await expect(
      waitForAgent37Instance({ client, instanceId: 'inst-1', budgetMs: 10_000 }),
    ).rejects.toThrow('last status "stopped"')
  })

  it('stops waiting on an instance that sleeps instead of reaching running', async () => {
    let reads = 0
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        reads += 1
        return 'sleeping'
      },
    })
    await expect(
      waitForAgent37Instance({ client, instanceId: 'inst-1', pollMs: 1 }),
    ).rejects.toThrow('did not reach a running status; last status "sleeping"')
    expect(reads).toBe(1)
  })

  it('ends the wait on an error status as a provider failure when the caller classifies it', async () => {
    const wireError: Agent37Status = JSON.parse('"error"')
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => wireError,
    })
    const failure = await waitForAgent37Instance({
      client,
      instanceId: 'inst-1',
      pollMs: 1,
      givenUp: ({ instance, waitedMs }) =>
        agent37WakeFailureOf({ instance, elapsedMs: waitedMs, wakeStartedAtMs: Date.now() }),
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect((failure as WakeFailedError).report.reason).toBe(EWakeFailure.Provider)
  })

  it('holds the caller deadline only over the pauses while the status is transient', async () => {
    let reads = 0
    let held = 0
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        reads += 1
        return reads <= 2 ? 'updating' : 'running'
      },
    })
    await waitForAgent37Instance({
      client,
      instanceId: 'inst-1',
      pollMs: 1,
      hold: async (work) => {
        held += 1
        return await work
      },
    })
    expect(held).toBe(2)
  })

  it('fails when Agent37 reports the instance failed instead of waiting on it', async () => {
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => 'failed',
    })
    await expect(
      waitForAgent37Instance({ client, instanceId: 'inst-1', pollMs: 1 }),
    ).rejects.toThrow('last status "failed"')
  })

  it('has no deadline of its own while Agent37 reports a transient status', async () => {
    const startAt = Date.now()
    let calls = 0
    const { client } = clientOf({
      versions: () => ({ status: 0, body: '' }),
      status: () => {
        calls += 1
        setSystemTime(new Date(startAt + calls * 10 * 60_000))
        return calls <= 4 ? 'starting' : 'running'
      },
    })
    try {
      const instance = await waitForAgent37Instance({ client, instanceId: 'inst-1', pollMs: 1 })
      expect(instance.status).toBe('running')
    } finally {
      setSystemTime()
    }
  })
})

describe('waitForAgent37Daemon', () => {
  it('returns once the port URL reports the bundle version, with no exec', async () => {
    const bundle = bundleOf()
    try {
      const { client, execs, probes } = clientOf({
        versions: () => ({ status: 200, body: `${bundle.version}\n` }),
      })
      await waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: bundle.version, url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        budgetMs: 10_000,
      })
      expect(execs).toHaveLength(0)
      expect(probes).toEqual([{ id: 'inst-1', port: 47300, path: '/version' }])
    } finally {
      bundle.cleanup()
    }
  })

  it('asks a mismatched daemon to restart and waits for the new version', async () => {
    const bundle = bundleOf()
    try {
      let restarted = false
      const { client, execs, probes } = clientOf({
        versions: (probe) => {
          if (probe.method === 'POST') {
            restarted = true
            return { status: 202, body: 'restarting' }
          }
          return restarted
            ? { status: 200, body: bundle.version }
            : { status: 200, body: 'atlas-daemon' }
        },
      })
      await waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: bundle.version, url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        budgetMs: 10_000,
      })
      expect(execs).toHaveLength(0)
      expect(probes[1]).toEqual({
        id: 'inst-1',
        port: 47300,
        path: '/restart',
        method: 'POST',
        authorization: 'Bearer daemon-token',
        body: JSON.stringify({
          bundleUrl: 'https://api/agent/daemon/bundle',
          bundleVersion: bundle.version,
        }),
      })
    } finally {
      bundle.cleanup()
    }
  })

  it('asks for a repair once when nothing answers, and resets the deadline when it repaired', async () => {
    const bundle = bundleOf()
    try {
      const { client } = clientOf({ versions: () => ({ status: 0, body: '' }) })
      let repairs = 0
      await expect(
        waitForAgent37Daemon({
          client,
          instanceId: 'inst-1',
          want: { version: bundle.version, url: 'https://api/agent/daemon/bundle' },
          token: 'daemon-token',
          budgetMs: 50,
          pollMs: 5,
          repairAfterMs: 0,
          repair: async () => {
            repairs += 1
            return true
          },
        }),
      ).rejects.toThrow('last version "none"')
      expect(repairs).toBe(1)
    } finally {
      bundle.cleanup()
    }
  })

  it('fails with the version it last saw when the daemon never catches up', async () => {
    const { client } = clientOf({ versions: () => ({ status: 200, body: 'atlas-daemon' }) })
    await expect(
      waitForAgent37Daemon({
        client,
        instanceId: 'inst-1',
        want: { version: 'expected', url: 'https://api/agent/daemon/bundle' },
        token: 'daemon-token',
        budgetMs: 250,
      }),
    ).rejects.toThrow('last version "atlas-daemon"')
  })
})
