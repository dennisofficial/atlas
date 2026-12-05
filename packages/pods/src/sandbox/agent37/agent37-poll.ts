import { setTimeout as pause } from 'node:timers/promises'

import { Agent37Error } from './agent37-client'

export type Agent37PollSignal = AbortSignal | undefined

export const pollPause = (args: { ms: number; signal?: Agent37PollSignal }): Promise<void> =>
  pause(args.ms, undefined, args.signal === undefined ? {} : { signal: args.signal })

export const AGENT37_POLL_MS = 500

export const AGENT37_REISSUE_POLLS = 20

export const AGENT37_NO_DEADLINE_MS = Number.POSITIVE_INFINITY

export const TRANSIENT_STATUSES: ReadonlySet<string> = new Set([
  'provisioning',
  'starting',
  'updating',
  'waking',
  'restarting',
  'stopping',
])

// Bun's fetch rejects a failed connection with a TypeError that carries the system error code
// (ECONNREFUSED, ENOTFOUND, ECONNRESET), and a timed-out signal with a DOMException TimeoutError.
const NETWORK_FAILURE_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EPIPE',
  'ConnectionRefused',
  'ConnectionClosed',
  'ConnectionReset',
  'FailedToOpenSocket',
])

const networkFailureOf = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false
  const code = Reflect.get(error, 'code')
  return typeof code === 'string' && NETWORK_FAILURE_CODES.has(code)
}

const passingReadFailureOf = (error: unknown): boolean => {
  if (error instanceof Agent37Error) return error.retryable
  if (error instanceof DOMException) return error.name === 'TimeoutError'
  return networkFailureOf(error)
}

export const agent37PollReadOf = async <T>(args: {
  read: () => Promise<T>
  instanceId: string
  signal?: Agent37PollSignal
  log?: ((line: string) => void) | undefined
}): Promise<T | null> => {
  try {
    return await args.read()
  } catch (error) {
    args.signal?.throwIfAborted()
    if (!passingReadFailureOf(error)) throw error
    args.log?.(
      `agent37 instance ${args.instanceId} read failed (${
        error instanceof Error ? error.message : String(error)
      }); reading it again`,
    )
    return null
  }
}

export const agent37StatusLogOf = (args: {
  instanceId: string
  log?: ((line: string) => void) | undefined
}): ((status: string) => void) => {
  let last: string | undefined
  return (status) => {
    if (status === last) return
    last = status
    args.log?.(`agent37 instance ${args.instanceId} is ${status}`)
  }
}
