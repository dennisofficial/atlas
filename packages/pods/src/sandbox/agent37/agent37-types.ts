// https://www.agent37.com/docs/agents-api/instances/sleep answers once the instance is asleep, which takes longer for a large-memory one.
export const AGENT37_SLEEP_TIMEOUT_MS = 5 * 60_000

export type Agent37Status =
  | 'provisioning'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'updating'
  | 'sleeping'
  | 'waking'
  | 'restarting'
  | 'stopped'
  | 'failed'
  | 'deleting'
  | 'deleted'

// https://www.agent37.com/docs/agents-api/instances — a status that never settles carries the reason
// Agent37 failed the operation, e.g. `{ code: "timeout", operation: "start" }` on a stuck wake.
export type Agent37StatusReason = {
  code: string
  message?: string | undefined
  detail?: string | undefined
  operation?: string | undefined
  at?: number | undefined
}

export type Agent37Instance = {
  id: string
  status: Agent37Status
  url: string
  status_reason?: Agent37StatusReason | null | undefined
  name?: string | undefined
  metadata?: Record<string, string> | null | undefined
  /** Creation time in epoch seconds. */
  created?: number | undefined
  /** When the instance went to sleep, in epoch seconds; null or absent while it never slept. */
  slept_at?: number | null | undefined
  resources?: Agent37Resources | undefined
}

export type Agent37Resources = { cpu: number; memory: number; disk: number }

// https://www.agent37.com/docs/agents-api/logs.md — null until the instance has ever booted.
export type Agent37Health = {
  running: boolean
  restart_count: number
  exit_code: number | null
  oom_suspected: boolean
}

export type Agent37Logs = {
  logs: string
  truncated: boolean
  health: Agent37Health | null
  fetched_at: number
}

export type Agent37CreateArgs = {
  template: string
  type: 'vm'
  region: 'us'
  name: string
  metadata: Record<string, string>
  resources: Agent37Resources
  mount_path: string
  auto_sleep: boolean
  idle_timeout_seconds: number
  env: Record<string, string>
}

export type Agent37ResizeArgs = {
  id: string
  cpu?: number | undefined
  memory?: number | undefined
  disk?: number | undefined
}

export type Agent37ExecResult = {
  exit_code: number
  stdout: string
  stderr: string
  truncated: boolean
}

export type Agent37Pid = { pid: number }

export type Agent37Answer = {
  status: number
  body: string
  headers?: Record<string, string> | undefined
}

export type Agent37ExecArgs = {
  id: string
  command: string
  background?: boolean
  name?: string
  user?: 'root'
}
