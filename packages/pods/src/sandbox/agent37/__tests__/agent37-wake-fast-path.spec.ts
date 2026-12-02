import { describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DAEMON_LINK_PROTOCOL_MIN_VERSION } from '@dltech/atlas-protocol'

import type { Agent37Answer, Agent37Client, Agent37Status } from '../agent37-client'
import { agent37BundleVersionOf } from '../agent37-daemon'
import { Agent37SandboxProvider } from '../agent37-sandbox-provider'

const unused = async (): Promise<never> => {
  throw new Error('unused')
}

const TARGET = { sandboxSessionId: 'pod-1', credentials: { apiKey: 'test' } }

const rigOf = async (args: {
  status: Agent37Status
  probe?: (path: string, version: string) => Agent37Answer
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-fast-'))
  const path = join(dir, 'daemon.js')
  writeFileSync(path, 'daemon')
  const version = await agent37BundleVersionOf(path)
  const calls = { get: 0, probe: [] as string[], signedUrl: 0 }
  const order: string[] = []
  let status = args.status
  const client: Agent37Client = {
    create: unused,
    list: unused,
    remove: unused,
    sleep: unused,
    resize: unused,
    update: unused,
    edit: unused,
    exec: unused,
    usage: unused,
    metrics: unused,
    events: unused,
    logs: async () => ({
      logs: '',
      truncated: false,
      health: { running: true, restart_count: 0, exit_code: null, oom_suspected: false },
      fetched_at: 0,
    }),
    get: async ({ id }) => {
      calls.get += 1
      return {
        id,
        status,
        url: `https://${id}.agent37.app`,
        resources: { cpu: 2, memory: 4, disk: 20 },
      }
    },
    start: async ({ id }) => {
      status = 'running'
      return { id, status }
    },
    probe: async ({ path: requested, method }) => {
      const probed = requested ?? '/'
      calls.probe.push(`${method ?? 'GET'} ${probed}`)
      return args.probe?.(probed, version) ?? { status: 200, body: version }
    },
    signedUrl: async () => {
      calls.signedUrl += 1
      order.push('signedUrl:start')
      await new Promise((resolve) => setTimeout(resolve, 20))
      order.push('signedUrl:end')
      return 'https://inst-1-47300.agent37.app'
    },
  }
  const provider = new Agent37SandboxProvider({
    env: { apiKey: 'test', template: 'atlas', resources: { cpu: 2, memory: 4, disk: 20 } },
    daemonBundle: { path },
    daemonBundleUrl: 'https://api.example/bundle',
    daemonSecret: 'test',
    client,
    instances: {
      find: async () => 'inst-1',
      remember: async () => undefined,
      forget: async () => undefined,
      seedStatus: async () => {
        order.push('seed:start')
        await new Promise((resolve) => setTimeout(resolve, 20))
        order.push('seed:end')
      },
    },
  })
  return { provider, calls, order, version, cleanup: () => rmSync(dir, { recursive: true }) }
}

describe('Agent37 wake of a resumed pod', () => {
  it('makes no version probe and reads the instance once before the endpoint', async () => {
    const rig = await rigOf({ status: 'sleeping' })
    try {
      const endpoint = await rig.provider.wake({
        target: TARGET,
        signal: new AbortController().signal,
      })

      expect(rig.calls.probe).toEqual([])
      expect(rig.calls.get).toBe(2)
      expect(endpoint.daemonVersionDeferred).toBe(true)
      expect(endpoint.vcpus).toBe(2)
      expect(endpoint.url).toStartWith('wss://')
    } finally {
      rig.cleanup()
    }
  })

  it('reads a running instance exactly once', async () => {
    const rig = await rigOf({ status: 'running' })
    try {
      await rig.provider.wake({ target: TARGET, signal: new AbortController().signal })

      expect(rig.calls.get).toBe(1)
    } finally {
      rig.cleanup()
    }
  })

  it('seeds the status while the signed url is being fetched', async () => {
    const rig = await rigOf({ status: 'running' })
    try {
      await rig.provider.wake({ target: TARGET, signal: new AbortController().signal })

      expect(rig.order.slice(0, 2).sort()).toEqual(['seed:start', 'signedUrl:start'])
    } finally {
      rig.cleanup()
    }
  })
})

describe('Agent37SandboxProvider.verifyDaemon', () => {
  const signal = new AbortController().signal

  it('accepts a hello that carries the wanted bundle version without any call', async () => {
    const rig = await rigOf({ status: 'running' })
    try {
      await rig.provider.verifyDaemon({ target: TARGET, signal, hello: { version: rig.version } })

      expect(rig.calls.probe).toEqual([])
      expect(rig.calls.get).toBe(0)
    } finally {
      rig.cleanup()
    }
  })

  it('accepts an older bundle whose protocol range overlaps this host', async () => {
    const rig = await rigOf({ status: 'running' })
    try {
      await rig.provider.verifyDaemon({
        target: TARGET,
        signal,
        hello: {
          version: 'older',
          protocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
          minProtocol: DAEMON_LINK_PROTOCOL_MIN_VERSION,
        },
      })

      expect(rig.calls.probe).toEqual([])
    } finally {
      rig.cleanup()
    }
  })

  it('restarts a daemon whose protocol is below the host range and waits for the new version', async () => {
    let restarted = false
    const rig = await rigOf({
      status: 'running',
      probe: (path, version) => {
        if (path === '/restart') {
          restarted = true
          return { status: 202, body: '' }
        }
        if (restarted) return { status: 200, body: version }
        return {
          status: 200,
          body: 'old',
          headers: { 'x-atlas-daemon-protocol': '1', 'x-atlas-daemon-min-protocol': '1' },
        }
      },
    })
    try {
      await rig.provider.verifyDaemon({
        target: TARGET,
        signal,
        hello: { version: 'old', protocol: 1, minProtocol: 1 },
      })

      expect(rig.calls.probe).toEqual(['GET /version', 'POST /restart', 'GET /version'])
    } finally {
      rig.cleanup()
    }
  })

  it('falls back to the version probe when the hello carries no protocol and the version differs', async () => {
    const rig = await rigOf({ status: 'running' })
    try {
      await rig.provider.verifyDaemon({ target: TARGET, signal, hello: { version: 'unknown' } })

      expect(rig.calls.probe[0]).toBe('GET /version')
    } finally {
      rig.cleanup()
    }
  })

  it('probes the version when no hello is given, as the connect fallback', async () => {
    const rig = await rigOf({ status: 'running' })
    try {
      await rig.provider.verifyDaemon({ target: TARGET, signal })

      expect(rig.calls.probe).toEqual(['GET /version'])
    } finally {
      rig.cleanup()
    }
  })

  it('refuses a daemon whose minimum protocol is above what this host speaks', async () => {
    const rig = await rigOf({
      status: 'running',
      probe: () => ({
        status: 200,
        body: 'newer',
        headers: { 'x-atlas-daemon-protocol': '99', 'x-atlas-daemon-min-protocol': '99' },
      }),
    })
    try {
      await expect(
        rig.provider.verifyDaemon({
          target: TARGET,
          signal,
          hello: { version: 'newer', protocol: 99, minProtocol: 99 },
        }),
      ).rejects.toThrow('newer than this host speaks')
    } finally {
      rig.cleanup()
    }
  })
})

describe('agent37BundleVersionOf', () => {
  it('reads an unchanged bundle once and rereads one that changed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-memo-'))
    const path = join(dir, 'daemon.js')
    try {
      writeFileSync(path, 'one')
      const first = agent37BundleVersionOf(path)
      expect(await agent37BundleVersionOf(path)).toBe(await first)
      writeFileSync(path, 'two!')
      expect(await agent37BundleVersionOf(path)).not.toBe(await first)
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})
