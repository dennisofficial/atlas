import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'

import {
  DAEMON_LINK_PROTOCOL_MIN_VERSION,
  DAEMON_LINK_PROTOCOL_VERSION,
  DAEMON_MIN_PROTOCOL_HEADER,
  DAEMON_PORT,
  DAEMON_PROTOCOL_HEADER,
} from '@dltech/atlas-protocol'

import type { DeadlineHold } from '../wake-deadline'
import type { Agent37Client } from './agent37-client'
import {
  AGENT37_NO_DEADLINE_MS,
  AGENT37_POLL_MS,
  agent37PollReadOf,
  agent37StatusLogOf,
  pollPause,
  TRANSIENT_STATUSES,
} from './agent37-poll'
import type { Agent37Instance } from './agent37-types'

const DEFAULT_LISTEN_BUDGET_MS = 3 * 60_000
const LISTEN_POLL_MS = 1_000
const DEFAULT_REPAIR_AFTER_MS = 30_000
const RESTART_ACCEPTED = new Set([202, 409])
const ENDED_STATUSES: ReadonlySet<string> = new Set(['stopped', 'failed', 'deleting', 'deleted'])

export type Agent37DaemonBundle = { path: string }

export enum EDaemonSkew {
  Compatible = 'compatible',
  Restart = 'restart',
  HostTooOld = 'host-too-old',
}

export type Agent37DaemonReport = {
  version: string
  protocol: number | undefined
  minProtocol: number | undefined
}

export type Agent37DaemonWant = {
  version: string
  url: string
  protocol?: number | undefined
  minProtocol?: number | undefined
}

const bundleVersions = new Map<string, Promise<string>>()

export const agent37BundleVersionOf = async (path: string): Promise<string> => {
  const { mtimeMs, size } = await stat(path)
  const key = `${path}:${mtimeMs}:${size}`
  const known = bundleVersions.get(key)
  if (known !== undefined) return known
  const version = Bun.file(path)
    .text()
    .then((text) => createHash('sha256').update(text).digest('hex'))
  bundleVersions.set(key, version)
  version.catch(() => bundleVersions.delete(key))
  return version
}

export const pinnedDaemonBundleUrlOf = (args: { url: string; version: string }): string =>
  `${args.url}${args.url.includes('?') ? '&' : '?'}version=${args.version}`

// docs/decisions/0017-wire-protocol-skew.md: the newer side talks down. A daemon that reports a
// protocol range overlapping this host's is served as it is; only a daemon too old for the host (or
// one built before it reported a range) is restarted, and a newer daemon is never downgraded, since
// that downgrade is what let two host generations trade one sandbox back and forth.
export const daemonSkewOf = (args: {
  report: Agent37DaemonReport
  want: Agent37DaemonWant
}): EDaemonSkew => {
  if (args.report.version === args.want.version) return EDaemonSkew.Compatible
  const protocol = args.want.protocol ?? DAEMON_LINK_PROTOCOL_VERSION
  const minProtocol = args.want.minProtocol ?? DAEMON_LINK_PROTOCOL_MIN_VERSION
  const reported = args.report.protocol
  if (reported === undefined) return EDaemonSkew.Restart
  const reportedMin = args.report.minProtocol ?? reported
  if (reportedMin > protocol) return EDaemonSkew.HostTooOld
  if (reported < minProtocol) return EDaemonSkew.Restart
  return EDaemonSkew.Compatible
}

const numberHeaderOf = (headers: Record<string, string> | undefined, name: string): number => {
  const raw = headers?.[name]
  if (raw === undefined) return Number.NaN
  const value = Number(raw)
  return Number.isInteger(value) ? value : Number.NaN
}

const protocolHeaderOf = (headers: Record<string, string> | undefined, name: string) => {
  const value = numberHeaderOf(headers, name)
  return Number.isNaN(value) ? undefined : value
}

// https://www.agent37.com/docs/agents-api/exec — a fresh instance can report `running` before its
// ports answer, so reachability is read off the routed URL rather than an exec.
export const waitForAgent37Instance = async (args: {
  client: Agent37Client
  instanceId: string
  budgetMs?: number | undefined
  pollMs?: number | undefined
  signal?: AbortSignal | undefined
  givenUp?: ((args: { instance: Agent37Instance; waitedMs: number }) => Error | null) | undefined
  hold?: DeadlineHold | undefined
  log?: ((line: string) => void) | undefined
}): Promise<Agent37Instance> => {
  const budgetMs = args.budgetMs ?? AGENT37_NO_DEADLINE_MS
  const pollMs = args.pollMs ?? AGENT37_POLL_MS
  const watchingAt = Date.now()
  const deadline = watchingAt + budgetMs
  const statusNote = agent37StatusLogOf({
    instanceId: args.instanceId,
    ...(args.log === undefined ? {} : { log: args.log }),
  })
  let status = 'unknown'
  for (;;) {
    args.signal?.throwIfAborted()
    const instance = await agent37PollReadOf({
      read: () => args.client.get({ id: args.instanceId, retryUntil: args.signal }),
      instanceId: args.instanceId,
      signal: args.signal,
      log: args.log,
    })
    if (instance === null) {
      await pollPause({ ms: pollMs, signal: args.signal })
      continue
    }
    status = instance.status
    if (status === 'running') {
      statusNote(status)
      return instance
    }
    const givenUp = args.givenUp?.({ instance, waitedMs: Date.now() - watchingAt }) ?? null
    if (givenUp !== null) throw givenUp
    if (ENDED_STATUSES.has(status)) {
      throw new Error(`agent37 instance ${args.instanceId} ended; last status "${status}"`)
    }
    if (!TRANSIENT_STATUSES.has(status)) {
      throw new Error(
        `agent37 instance ${args.instanceId} did not reach a running status; last status "${status}"`,
      )
    }
    if (Date.now() >= deadline) break
    statusNote(status)
    const pausing = pollPause({ ms: pollMs, signal: args.signal })
    await (args.hold === undefined ? pausing : args.hold(pausing))
  }
  throw new Error(
    `agent37 instance ${args.instanceId} did not reach a running status within ${Math.floor(
      budgetMs / 1000,
    )}s; last status "${status}"`,
  )
}

const daemonReportOf = async (args: {
  client: Agent37Client
  instanceId: string
}): Promise<Agent37DaemonReport | undefined> => {
  const answer = await args.client.probe({
    id: args.instanceId,
    port: DAEMON_PORT,
    path: '/version',
  })
  if (answer.status !== 200) return undefined
  const version = answer.body.trim()
  if (version === '') return undefined
  return {
    version,
    protocol: protocolHeaderOf(answer.headers, DAEMON_PROTOCOL_HEADER),
    minProtocol: protocolHeaderOf(answer.headers, DAEMON_MIN_PROTOCOL_HEADER),
  }
}

const restartDaemon = async (args: {
  client: Agent37Client
  instanceId: string
  token: string
  want: Agent37DaemonWant
}): Promise<boolean> => {
  const answer = await args.client.probe({
    id: args.instanceId,
    port: DAEMON_PORT,
    path: '/restart',
    method: 'POST',
    authorization: `Bearer ${args.token}`,
    body: JSON.stringify({ bundleUrl: args.want.url, bundleVersion: args.want.version }),
  })
  return RESTART_ACCEPTED.has(answer.status)
}

export const waitForAgent37Daemon = async (args: {
  client: Agent37Client
  instanceId: string
  want: Agent37DaemonWant
  token: string
  budgetMs?: number | undefined
  pollMs?: number | undefined
  repairAfterMs?: number | undefined
  repair?: (() => Promise<boolean>) | undefined
  signal?: AbortSignal | undefined
  log?: ((line: string) => void) | undefined
}): Promise<boolean> => {
  const budgetMs = args.budgetMs ?? DEFAULT_LISTEN_BUDGET_MS
  const pollMs = args.pollMs ?? LISTEN_POLL_MS
  const repairAfterMs = args.repairAfterMs ?? DEFAULT_REPAIR_AFTER_MS
  const startedAt = Date.now()
  let deadline = startedAt + budgetMs
  let running: string | undefined
  let restarted = false
  let repaired = false
  let didRepair = false
  for (;;) {
    args.signal?.throwIfAborted()
    const report = await daemonReportOf(args)
    running = report?.version
    if (report === undefined && !repaired) {
      if (args.repair !== undefined && Date.now() - startedAt >= repairAfterMs) {
        repaired = true
        args.log?.(
          `agent37 instance ${args.instanceId} answers no daemon after ${Math.floor(
            (Date.now() - startedAt) / 1000,
          )}s; checking whether its container crash-loops`,
        )
        if (await args.repair()) {
          didRepair = true
          deadline = Date.now() + budgetMs
        }
      }
    }
    if (report !== undefined) {
      const skew = daemonSkewOf({ report, want: args.want })
      if (skew === EDaemonSkew.Compatible) {
        args.log?.(`agent37 instance ${args.instanceId} runs daemon ${report.version}`)
        return didRepair
      }
      if (skew === EDaemonSkew.HostTooOld) {
        throw new Error(
          `agent37 instance ${args.instanceId} runs daemon "${report.version}" (protocol ${
            report.protocol ?? 'unknown'
          }–${report.minProtocol ?? 'unknown'}), newer than this host speaks (protocol ${
            args.want.protocol ?? DAEMON_LINK_PROTOCOL_VERSION
          }–${
            args.want.minProtocol ?? DAEMON_LINK_PROTOCOL_MIN_VERSION
          }); leaving it for the host that speaks it`,
        )
      }
      if (!restarted) {
        args.log?.(
          `agent37 instance ${args.instanceId} runs daemon "${report.version}" (protocol ${
            report.protocol ?? 'unknown'
          }–${report.minProtocol ?? 'unknown'}), needs "${
            args.want.version
          }" — restarting it onto that bundle`,
        )
        restarted = await restartDaemon({ ...args, want: args.want })
      }
    }
    if (Date.now() >= deadline) break
    await pollPause({ ms: pollMs, signal: args.signal })
  }
  throw new Error(
    `agent37 instance ${args.instanceId} daemon did not answer version ${
      args.want.version
    } on port ${DAEMON_PORT} within ${Math.floor(
      budgetMs / 1000,
    )}s; last version "${running ?? 'none'}"`,
  )
}
