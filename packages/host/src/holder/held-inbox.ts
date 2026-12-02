import {
  actionableInboxIds,
  INBOX_KIND_EVENT,
  INBOX_KIND_RECORD,
  INBOX_KIND_STOP,
  INBOX_KIND_WAKE_RETRY,
  inboxEventOf,
  isTurnTaking,
  type PodResizeNotice,
  type PodResizeStarted,
  type ThreadId,
  type InboxEntry,
  type PrepareFailure,
} from '@dltech/atlas-core'

import type { ControlPlane } from '@dltech/atlas-control'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { isCommandKind } from './command-intake'
import { holdsEnding } from './held-endings'
import type { HeldSessionDeps } from './held-session-deps'

const INBOX_PAGE_LIMIT = 100
export const INBOX_INTAKE_MAX_PAGES = 10

export const readInboxPages = async (args: {
  plane: ControlPlane
  sessionId: string
  forThread: ThreadId | null
  maxPages?: number
}): Promise<InboxEntry[]> => {
  const entries: InboxEntry[] = []
  let afterId = 0
  for (let pages = 0; pages < (args.maxPages ?? Infinity); pages += 1) {
    const page = await args.plane.readInbox({
      sessionId: args.sessionId,
      afterId,
      limit: INBOX_PAGE_LIMIT,
      forThread: args.forThread,
    })
    entries.push(...page)
    const last = page[page.length - 1]
    if (last === undefined || page.length < INBOX_PAGE_LIMIT) break
    afterId = last.inboxId
  }
  return entries
}

export const fetchInboxEntries = async (args: {
  plane: ControlPlane
  sessionId: string
  forThread: ThreadId | null
  maxPages?: number
  log?: LogPort | undefined
}): Promise<InboxEntry[]> => {
  try {
    return await readInboxPages({
      ...args,
      ...(args.maxPages === undefined ? {} : { maxPages: args.maxPages }),
    })
  } catch (error) {
    args.log?.error({
      source: 'holder.intake',
      message: 'reading the inbox failed',
      ...logFieldsOf({ error }),
    })
    throw error
  }
}

export const readFullInbox = (deps: HeldSessionDeps): Promise<InboxEntry[]> =>
  readInboxPages({ plane: deps.plane, sessionId: deps.sessionId, forThread: null })

export const readThreadInbox = (args: {
  plane: ControlPlane
  sessionId: string
  threadId: ThreadId
}): Promise<InboxEntry[]> =>
  readInboxPages({ plane: args.plane, sessionId: args.sessionId, forThread: args.threadId })

export {
  logPendingInputIdsOf,
  logPendingNoticeIdsOf,
  podResizedNoticeIdsOf,
} from '@dltech/atlas-core'

export const isNoticeEntry = (entry: InboxEntry): boolean =>
  entry.kind === INBOX_KIND_EVENT || entry.kind === INBOX_KIND_RECORD

export const isQuietNotice = (entry: InboxEntry): boolean => {
  if (!isNoticeEntry(entry)) return false
  if (entry.kind === INBOX_KIND_RECORD) return true
  const read = inboxEventOf(entry.payload)
  return read.ok && !holdsEnding(read.event) && !isTurnTaking(read.event)
}

export const isWakeRetryEntry = (entry: InboxEntry): boolean => entry.kind === INBOX_KIND_WAKE_RETRY

export const takesTurnEntry = (entry: InboxEntry): boolean =>
  !isQuietNotice(entry) && !isWakeRetryEntry(entry)

export const waitingInputIdsOf = (args: {
  ids: readonly number[]
  failure: PrepareFailure | undefined
}): number[] => args.ids.filter((id) => args.failure === undefined || id > args.failure.inboxHead)

export const actionableEntries = (args: {
  entries: readonly InboxEntry[]
  failure: PrepareFailure | undefined
}): InboxEntry[] => {
  const ids = new Set(actionableInboxIds(args))
  return args.entries.filter((entry) => ids.has(entry.inboxId))
}

export const isStop = (entry: InboxEntry): boolean => entry.kind === INBOX_KIND_STOP

export const podResizeStartedOf = (entry: InboxEntry): PodResizeStarted | undefined => {
  if (entry.kind !== INBOX_KIND_RECORD) return undefined
  const read = inboxEventOf(entry.payload)
  return read.ok && read.event.type === 'pod-resize-started' ? read.event : undefined
}

export const isPodResizeStarted = (entry: InboxEntry): boolean =>
  podResizeStartedOf(entry) !== undefined

export const isResizeEntry = (entry: InboxEntry): boolean =>
  isPodResizeStarted(entry) || carriesPodResized(entry)

export const isInterrupt = (entry: InboxEntry): boolean => isStop(entry) || isResizeEntry(entry)

export const podResizedOf = (entry: InboxEntry): PodResizeNotice | undefined => {
  if (entry.kind !== INBOX_KIND_RECORD) return undefined
  const read = inboxEventOf(entry.payload)
  return read.ok && read.event.type === 'pod-resized' ? read.event : undefined
}

export const carriesPodResized = (entry: InboxEntry): boolean => podResizedOf(entry) !== undefined

export { queuedPromptAtOf, stopSettledPromptOf } from '@dltech/atlas-core'

export const isCommandEntry = (entry: InboxEntry): boolean => isCommandKind(entry.kind)

export const isBookkeepingEntry = (entry: InboxEntry): boolean =>
  isCommandEntry(entry) || isQuietNotice(entry)

export const understandsCommand = (deps: HeldSessionDeps, entry: InboxEntry): boolean =>
  !isCommandKind(entry.kind) || deps.commands?.byInboxKind.has(entry.kind) === true
