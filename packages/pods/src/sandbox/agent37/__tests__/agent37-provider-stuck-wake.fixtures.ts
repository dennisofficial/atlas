import type { Agent37Client } from '../agent37-client'
import type {
  Agent37Health,
  Agent37Instance,
  Agent37Logs,
  Agent37Status,
  Agent37StatusReason,
} from '../agent37-types'

export const START_STAMP_MS = 1_796_236_934_000
export const START_TIMEOUT_AT = 1_796_236_934

export const START_TIMEOUT: Agent37StatusReason = {
  code: 'timeout',
  message:
    'The operation timed out before the instance was ready. Try again, and contact support if it persists.',
  detail: 'host operation timed out after 1599557ms',
  operation: 'start',
  at: START_TIMEOUT_AT,
}

const HEALTHY: Agent37Health = {
  running: true,
  restart_count: 0,
  exit_code: null,
  oom_suspected: false,
}

export const instanceOf = (
  status: Agent37Status,
  reason?: Agent37StatusReason | null,
  sleptAt?: number | null,
): Agent37Instance => ({
  id: 'inst-1',
  status,
  url: 'https://inst-1.agent37.app',
  ...(reason === undefined ? {} : { status_reason: reason }),
  ...(sleptAt === undefined ? {} : { slept_at: sleptAt }),
})

export const clientOf = (args: {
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
