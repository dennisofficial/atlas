import { SandboxUnavailableError } from '@dltech/atlas-host'

import { Agent37Error, liveAgent37Client, type Agent37Client } from './agent37-client'

export type WakeProgress = {
  instanceId: string | undefined
  attempts: number
  last: { status: number; code: string } | undefined
}

export const wakeProgressOf = (): WakeProgress => ({
  instanceId: undefined,
  attempts: 0,
  last: undefined,
})

export const agent37WakeClientOf = (args: {
  apiKey: string
  signal: AbortSignal
  progress: WakeProgress
  fetch?: typeof fetch | undefined
  retry?: { attempts: number; delayMs: number } | undefined
}): Agent37Client =>
  liveAgent37Client({
    apiKey: args.apiKey,
    fetch: args.fetch,
    retry: args.retry,
    retryUntil: args.signal,
    onRetry: (report) => {
      args.progress.attempts += 1
      args.progress.last = { status: report.status, code: report.code }
    },
  })

export const wakeDetailOf = (args: { progress: WakeProgress; elapsedMs: number }): string => {
  const { instanceId, attempts, last } = args.progress
  return [
    instanceId === undefined
      ? 'agent37 instance not created yet'
      : `agent37 instance ${instanceId}`,
    `${Math.round(args.elapsedMs / 1000)} s elapsed`,
    ...(last === undefined ? [] : [`${attempts} attempts`, `last ${last.status} ${last.code}`]),
  ].join(', ')
}

export const unavailable = (args: { sessionId: string; error: unknown }): SandboxUnavailableError =>
  new SandboxUnavailableError(
    `sandbox for ${args.sessionId} is unavailable: ${
      args.error instanceof Error ? args.error.message : String(args.error)
    }`,
  )

// https://www.agent37.com/docs/agents-api/errors — the account is out of instances or the region is
// out of room; neither is the session's fault, so the reader gets the next step instead of a status.
const CAPACITY_MESSAGES: Record<string, string> = {
  instance_limit_reached:
    'Agent37 is at its instance limit. Archive a few sessions or raise your Agent37 tier, then retry',
  capacity_unavailable: 'Agent37 has no capacity for this sandbox right now. Retry in a minute',
  no_capacity: 'Agent37 has no capacity for this sandbox right now. Retry in a minute',
}

export const capacityMessageOf = (error: unknown): string | undefined =>
  error instanceof Agent37Error ? CAPACITY_MESSAGES[error.code] : undefined
