import type { Agent37Client } from '../agent37-client'
import type { Agent37Health, Agent37Logs, Agent37Status } from '../agent37-types'

export const HEALTHY: Agent37Health = {
  running: true,
  restart_count: 0,
  exit_code: null,
  oom_suspected: false,
}

export const logsOf = (health: Agent37Health | null): Agent37Logs => ({
  logs: '',
  truncated: false,
  health,
  fetched_at: 0,
})

export const statusesOf = (statuses: readonly Agent37Status[]) => {
  let reads = 0
  const get: Agent37Client['get'] = async ({ id }) => {
    const status = statuses[Math.min(reads, statuses.length - 1)] ?? 'running'
    reads += 1
    return { id, status, url: `https://${id}.agent37.app` }
  }
  return { get, reads: () => reads }
}

export const clientOf = (args: {
  get: Agent37Client['get']
  logs?: (() => Agent37Logs) | undefined
}) => {
  const updates: string[] = []
  const slept: string[] = []
  const started: string[] = []
  const client: Agent37Client = {
    create: async () => {
      throw new Error('unused')
    },
    get: args.get,
    list: async () => ({ data: [] }),
    remove: async () => undefined,
    sleep: async ({ id }) => void slept.push(id),
    start: async ({ id }) => {
      started.push(id)
      return { id, status: 'running' }
    },
    resize: async ({ id }) => ({ id, status: 'running', url: '' }),
    update: async ({ id }) => {
      updates.push(id)
      return { id, status: 'updating' }
    },
    edit: async ({ id, metadata }) => ({
      id,
      status: 'running',
      url: `https://${id}.agent37.app`,
      metadata,
    }),
    logs: async () => (args.logs === undefined ? logsOf(HEALTHY) : args.logs()),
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
  return { client, updates, slept, started }
}
