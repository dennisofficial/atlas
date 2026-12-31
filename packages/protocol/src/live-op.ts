import { z } from 'zod'

export enum ELiveOpFailure {
  Asleep = 'asleep',
  Absent = 'absent',
  Failed = 'failed',
}

export const liveOpFailureSchema = z.strictObject({
  reason: z.enum(ELiveOpFailure),
  message: z.string(),
})
export type LiveOpFailure = z.infer<typeof liveOpFailureSchema>

export const CP_POD_OPS = [
  'stat',
  'readFile',
  'readBytes',
  'putFile',
  'readDirectory',
  'glob',
  'searchFiles',
  'terminal.open',
  'terminal.write',
  'terminal.resize',
  'terminal.close',
  'terminal.read',
  'metrics.subscribe',
  'metrics.unsubscribe',
  'services.log',
  'previews.ensure',
  'previews.status',
] as const

export enum EPodNotReady {
  NotReady = 'pod-not-ready',
}

export const LIVE_OP_MAX_BYTES = 1_048_576
export const LIVE_OP_TIMEOUT_MS = 15_000
export const PUT_FILE_TIMEOUT_MS = 5 * 60 * 1000
export const liveOpTimeoutMsOf = (op: string): number =>
  op === 'putFile' ? PUT_FILE_TIMEOUT_MS : LIVE_OP_TIMEOUT_MS
export const FILES_SEARCH_LIMIT = 200
export const POD_PARKED_MESSAGE = 'pod is asleep'
export const SESSION_ARCHIVED_MESSAGE = 'session is archived — unarchive it to continue'
