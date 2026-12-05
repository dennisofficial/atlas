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

const INSTANCE: Agent37Instance = {
  id: 'inst-1',
  status: 'running',
  url: 'https://inst-1.agent37.app',
}

export const bundleOf = (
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

export type ProbeArgs = {
  id: string
  port: number
  path?: string
  method?: 'GET' | 'POST'
  authorization?: string
  body?: string
}

export const clientOf = (args: {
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
