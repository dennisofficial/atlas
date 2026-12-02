import {
  EMessageOrigin,
  saidBy,
  type Attachment,
  type RecordEventBody,
  type SourceCapture,
  type ThreadId,
} from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import type { HostTimers } from '../ports'
import { markdownSourcesOf } from './markdown-sources'

export const ATTACHMENT_CAPTURE_TIMEOUT_MS = 20_000

const LOG_SOURCE = 'holder.record'

export type AttachmentCapture = {
  baseDirectoryOf(threadId: ThreadId): string
  capture(args: {
    refs: readonly SourceCapture[]
    key: string
    threadId: ThreadId
    signal: AbortSignal
    baseDirectory?: string | undefined
  }): Promise<readonly Attachment[]>
}

const textOf = (body: RecordEventBody): string | undefined => {
  if (body.type === 'assistant-said')
    return body.parts
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n\n')
  if (body.type === 'user-said') return body.text
  return undefined
}

const OWN_POD_ORIGINS: ReadonlySet<EMessageOrigin> = new Set([
  EMessageOrigin.Operator,
  EMessageOrigin.ParentAgent,
  EMessageOrigin.ChildAgent,
])

const capturableHere = (body: RecordEventBody): boolean => {
  if (body.type !== 'user-said') return true
  if (body.sender !== undefined) return false
  return OWN_POD_ORIGINS.has(saidBy(body))
}

const sourcesOf = (body: RecordEventBody): ReadonlySet<string> => {
  if (body.type !== 'assistant-said' && body.type !== 'user-said') return new Set()
  return new Set(
    (body.attachments ?? []).flatMap((one) => (one.source === undefined ? [] : [one.source])),
  )
}

type CaptureAttempt =
  | { kind: 'captured'; attachments: readonly Attachment[] }
  | { kind: 'failed'; error: unknown }
  | { kind: 'timedOut' }

const boundedCapture = async (args: {
  captures: AttachmentCapture
  refs: readonly SourceCapture[]
  key: string
  threadId: ThreadId
  baseDirectory?: string | undefined
  timers: HostTimers
  timeoutMs: number
}): Promise<CaptureAttempt> => {
  const controller = new AbortController()
  let timer: unknown
  const expired = new Promise<CaptureAttempt>((resolve) => {
    timer = args.timers.setTimeout(() => {
      controller.abort()
      resolve({ kind: 'timedOut' })
    }, args.timeoutMs)
  })
  const attempted = args.captures
    .capture({
      refs: args.refs,
      key: args.key,
      threadId: args.threadId,
      signal: controller.signal,
      ...(args.baseDirectory === undefined ? {} : { baseDirectory: args.baseDirectory }),
    })
    .then(
      (attachments): CaptureAttempt => ({ kind: 'captured', attachments }),
      (error): CaptureAttempt => ({ kind: 'failed', error }),
    )
  try {
    return await Promise.race([attempted, expired])
  } finally {
    args.timers.clearTimeout(timer)
  }
}

const errorTextOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const storeTranscriptAttachments = async (args: {
  body: RecordEventBody
  captures?: AttachmentCapture | undefined
  baseDirectory?: string | undefined
  key: string
  threadId: ThreadId
  timers: HostTimers
  timeoutMs?: number | undefined
  log?: LogPort | undefined
}): Promise<RecordEventBody> => {
  const { captures } = args
  if (captures === undefined) return args.body
  if (args.body.type !== 'assistant-said' && args.body.type !== 'user-said') return args.body
  if (!capturableHere(args.body)) return args.body
  const text = textOf(args.body)
  if (text === undefined || text.length === 0) return args.body
  const known = sourcesOf(args.body)
  const baseDirectory = args.baseDirectory ?? captures.baseDirectoryOf(args.threadId)
  const refs = markdownSourcesOf({ text, baseDirectory }).filter(
    (ref) => !known.has(ref.destination),
  )
  if (refs.length === 0) return args.body
  const attempt = await boundedCapture({
    captures,
    refs,
    key: args.key,
    threadId: args.threadId,
    baseDirectory,
    timers: args.timers,
    timeoutMs: args.timeoutMs ?? ATTACHMENT_CAPTURE_TIMEOUT_MS,
  })
  if (attempt.kind === 'captured') {
    if (attempt.attachments.length === 0) return args.body
    return { ...args.body, attachments: [...(args.body.attachments ?? []), ...attempt.attachments] }
  }
  args.log?.warn({
    source: LOG_SOURCE,
    message:
      attempt.kind === 'timedOut'
        ? 'transcript attachments were not stored within their deadline'
        : 'transcript attachments could not be stored',
    ...(attempt.kind === 'failed' ? { error: errorTextOf(attempt.error) } : {}),
    data: { references: refs.length, key: args.key },
  })
  return args.body
}
