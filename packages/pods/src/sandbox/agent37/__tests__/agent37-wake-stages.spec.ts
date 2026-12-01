import { describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EPodStart } from '../../sandbox-provider'
import type { Agent37Client, Agent37Status } from '../agent37-client'
import { agent37BundleVersionOf } from '../agent37-daemon'
import { Agent37SandboxProvider } from '../agent37-sandbox-provider'

const unused = async (): Promise<never> => {
  throw new Error('unused')
}

const wakeOf = async (args: {
  sleeping: boolean
  restart?: boolean
  created?: boolean
  sleptAt?: number
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-agent37-stages-'))
  const path = join(dir, 'daemon.js')
  writeFileSync(path, 'daemon')
  try {
    const version = await agent37BundleVersionOf(path)
    const time = { now: 100 }
    let status: Agent37Status = args.sleeping ? 'sleeping' : 'running'
    let restarted = false
    const client: Agent37Client = {
      create: async ({ name }) => ({
        id: 'inst-1',
        status: 'running',
        url: 'https://inst-1.agent37.app',
        name,
      }),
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
      get: async ({ id }) => {
        time.now += 20
        return {
          id,
          status,
          url: `https://${id}.agent37.app`,
          ...(args.sleptAt === undefined ? {} : { slept_at: args.sleptAt }),
        }
      },
      start: async ({ id }) => {
        time.now += 300
        status = 'running'
        return { id, status }
      },
      logs: async () => {
        time.now += 40
        return {
          logs: '',
          truncated: false,
          health: { running: true, restart_count: 0, exit_code: null, oom_suspected: false },
          fetched_at: 0,
        }
      },
      probe: async ({ path }) => {
        if (path === '/restart') {
          time.now += 25
          restarted = true
          return { status: 202, body: '' }
        }
        time.now += 500
        return { status: 200, body: args.restart && !restarted ? 'old' : version }
      },
      signedUrl: async () => {
        time.now += 90
        return 'https://inst-1-47300.agent37.app'
      },
    }
    const provider = new Agent37SandboxProvider({
      env: { apiKey: 'test', template: 'atlas', resources: { cpu: 2, memory: 4, disk: 20 } },
      daemonBundle: { path },
      daemonBundleUrl: 'https://api.example/bundle',
      daemonSecret: 'test',
      client,
      monotonicNow: () => time.now,
      instances: {
        find: async () => (args.created === true ? null : 'inst-1'),
        remember: async () => undefined,
        forget: async () => undefined,
        seedStatus: async () => undefined,
      },
    })
    return await provider.wake({
      target: {
        sandboxSessionId: 'pod-1',
        credentials: { apiKey: 'test' },
      },
      signal: new AbortController().signal,
    })
  } finally {
    rmSync(dir, { recursive: true })
  }
}

describe('Agent37 wake stage timings', () => {
  it('measures start until running and leaves the daemon version to the link when the pod resumed', async () => {
    const endpoint = await wakeOf({ sleeping: true })
    expect(endpoint.start).toBe(EPodStart.Woke)
    expect(endpoint.stages).toEqual({
      instanceStartMs: 320,
      daemonReadyMs: 0,
      settleWaitMs: 20,
      startCallMs: 300,
      startRetries: 0,
      runningWaitMs: 20,
      retries: 0,
    })
    expect(endpoint.daemonVersionDeferred).toBe(true)
  })

  it('carries how long a sleeping instance slept, and nothing for one that was awake', async () => {
    const sleptAt = Math.floor(Date.now() / 1000) - 2 * 3_600
    const woke = await wakeOf({ sleeping: true, sleptAt })
    expect(woke.stages?.sleptForMs).toBeGreaterThanOrEqual(7_200_000)

    const awake = await wakeOf({ sleeping: false })
    expect(awake.stages?.sleptForMs).toBeUndefined()
  })

  it('reports zero start and zero daemon time for a pod that was already running', async () => {
    const endpoint = await wakeOf({ sleeping: false })
    expect(endpoint.start).toBe(EPodStart.Running)
    expect(endpoint.stages).toEqual({
      instanceStartMs: 0,
      daemonReadyMs: 0,
      settleWaitMs: 20,
      startCallMs: 0,
      startRetries: 0,
      runningWaitMs: 0,
      retries: 0,
    })
    expect(endpoint.daemonVersionDeferred).toBe(true)
  })

  it('probes the daemon version and times it for a pod that was just created', async () => {
    const endpoint = await wakeOf({ sleeping: false, created: true })
    expect(endpoint.start).toBe(EPodStart.Created)
    expect(endpoint.stages?.daemonReadyMs).toBeGreaterThanOrEqual(500)
    expect(endpoint.stages?.createCallMs).toBe(0)
    expect(endpoint.stages?.createRunningMs).toBe(20)
    expect(endpoint.daemonVersionDeferred).toBeUndefined()
  })

  it('includes a daemon restart and its next compatible version probe on the slow path', async () => {
    const endpoint = await wakeOf({ sleeping: false, created: true, restart: true })
    expect(endpoint.stages?.daemonReadyMs).toBeGreaterThanOrEqual(1_025)
  })
})
