import { describe, expect, it } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import type { Agent37Client } from '../agent37-client'
import { readyAgent37Instance } from '../agent37-lifecycle'
import type {
  Agent37Health,
  Agent37Instance,
  Agent37Logs,
  Agent37Status,
  Agent37StatusReason,
} from '../agent37-types'

const START_TIMEOUT: Agent37StatusReason = {
  code: 'timeout',
  message:
    'The operation timed out before the instance was ready. Try again, and contact support if it persists.',
  detail: 'host operation timed out after 1599557ms',
  operation: 'start',
  at: 1_796_236_934,
}

const HEALTHY: Agent37Health = {
  running: true,
  restart_count: 0,
  exit_code: null,
  oom_suspected: false,
}

const instanceOf = (
  status: Agent37Status,
  reason?: Agent37StatusReason | null,
): Agent37Instance => ({
  id: 'inst-1',
  status,
  url: 'https://inst-1.agent37.app',
  ...(reason === undefined ? {} : { status_reason: reason }),
})

const clientOf = (args: {
  read: (seen: { count: number; started: boolean }) => Agent37Instance
}) => {
  const started: string[] = []
  const updates: string[] = []
  let count = 0
  let startCalled = false
  const logs = (): Agent37Logs => ({ logs: '', truncated: false, health: HEALTHY, fetched_at: 0 })
  const client: Agent37Client = {
    create: async () => {
      throw new Error('unused')
    },
    get: async ({ id }) => {
      const instance = args.read({ count, started: startCalled })
      count += 1
      return { ...instance, id }
    },
    list: async () => ({ data: [] }),
    remove: async () => undefined,
    sleep: async () => undefined,
    start: async ({ id }) => {
      started.push(id)
      startCalled = true
      return { id, status: 'running' }
    },
    resize: async ({ id }) => ({ id, status: 'running', url: '' }),
    update: async ({ id }) => {
      updates.push(id)
      return { id, status: 'updating' }
    },
    edit: async ({ id, metadata }) => ({ id, status: 'running', url: '', metadata }),
    logs: async () => logs(),
    exec: async () => ({ exit_code: 0, stdout: '', stderr: '', truncated: false }),
    probe: async () => ({ status: 200, body: '' }),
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
  return { client, started, updates }
}

describe('readyAgent37Instance on a provider-stuck wake', () => {
  it('fails the wake on the first poll, without a start or an update', async () => {
    const { client, started, updates } = clientOf({
      read: () => instanceOf('waking', START_TIMEOUT),
    })

    const waking = readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox (timeout on start)')
    expect(started).toEqual([])
    expect(updates).toEqual([])
  })

  it('calls off the start call once a read reports the provider verdict', async () => {
    let startCalled = false
    const { client } = clientOf({
      read: () =>
        instanceOf(startCalled ? 'waking' : 'sleeping', startCalled ? START_TIMEOUT : null),
    })
    const attempts: Array<string | undefined> = []
    const starting: Agent37Client = {
      ...client,
      start: async ({ id, retryUntil }) => {
        startCalled = true
        for (;;) {
          if (retryUntil?.aborted === true) throw new Error('the start was called off')
          attempts.push(id)
          await new Promise((resolve) => setTimeout(resolve, 1))
        }
      },
    }

    const waking = readyAgent37Instance({ client: starting, id: 'inst-1', pollMs: 1 })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox')
    const atVerdict = attempts.length
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(attempts).toHaveLength(atVerdict)
  })

  it('fails a wake whose start turns into a stuck waking instance', async () => {
    let afterStart = 0
    const { client } = clientOf({
      read: ({ started: startCalled }) => {
        if (!startCalled) return instanceOf('sleeping')
        afterStart += 1
        return instanceOf('waking', START_TIMEOUT)
      },
    })

    const waking = readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox')
    expect(afterStart).toBe(1)
  })

  it('keeps waiting on a waking instance that carries no reason', async () => {
    let reads = 0
    const { client } = clientOf({
      read: () => {
        reads += 1
        return instanceOf(reads >= 3 ? 'running' : 'waking')
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).toBe(EPodStart.Running)
    expect(reads).toBe(3)
  })

  it('never fails a resize', async () => {
    let reads = 0
    const { client } = clientOf({
      read: () => {
        reads += 1
        return instanceOf(reads >= 3 ? 'running' : 'updating')
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).toBe(EPodStart.Running)
  })
})
