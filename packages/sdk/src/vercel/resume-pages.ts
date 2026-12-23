import type { UIMessage, UIMessageChunk } from 'ai'

import { allRowsOf, type RemoteEventStore, type StoreMessageEntry } from '../streams/port'
import { projectorOf, type ProjectionAnchor } from './projector'
import { messagesOfChunks } from './resume-stream'
import { resumeTokenOf, type ResumeToken } from './resume-token'
import { rowHashOf } from './row-hash'
import {
  snapshotBefore,
  storeFingerprintOf,
  type StoreProjectionOptions,
} from './resume-projection'
import type { UiStreamOptions } from './ui-chunks'

const PAGE = 1000

/** A row cursor and the chunk position a message or a projection starts at. */
type Anchor = { rowCursor: number; position: number }

const projectWholeLog = async (args: {
  store: RemoteEventStore
  streamId: string
  options: UiStreamOptions
}): Promise<{ messages: UIMessage[]; anchor: ProjectionAnchor }> => {
  const rows = await allRowsOf({ store: args.store, streamId: args.streamId, after: 0 })
  const projector = projectorOf({ options: args.options, metadataErrors: true })
  const chunks = rows.flatMap((row) =>
    projector.push(row.event, row.cursor).map((entry) => entry.chunk),
  )
  return { messages: await messagesOfChunks(chunks), anchor: projector.messageAnchor() }
}

const coverageOf = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
}): Promise<number | undefined> => {
  if (typeof args.store.coverage !== 'function') return undefined
  const coverage = await args.store.coverage({
    streamId: args.streamId,
    fingerprint: args.fingerprint,
  })
  return coverage === undefined || coverage <= 0 ? undefined : coverage
}

/** The message entries at or below the coverage cursor, the only ones a partial derivation completed. */
const coveredEntries = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  coverage: number
  limit: number
  before?: string | undefined
}): Promise<readonly StoreMessageEntry[]> => {
  if (typeof args.store.messages !== 'function') return []
  const entries = await args.store.messages({
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    limit: args.limit,
    ...(args.before === undefined ? {} : { before: args.before }),
  })
  return entries.filter((entry) => entry.rowCursor < args.coverage)
}

const messageAtOf = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  messageId: string
}): Promise<StoreMessageEntry | undefined> => {
  if (typeof args.store.messageAt !== 'function') return undefined
  return args.store.messageAt({
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    messageId: args.messageId,
  })
}

/**
 * Project the rows from `start` to an optional upper boundary, reading no further than that boundary.
 * Every chunk below `start.position` is dropped, so a snapshot older than the page is still usable.
 */
const projectMessages = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  options: UiStreamOptions
  start: Anchor
  stopPosition?: number | undefined
  readThroughRow?: number | undefined
}): Promise<{ messages: UIMessage[]; anchor: ProjectionAnchor }> => {
  const snapshot = await snapshotBefore({
    store: args.store,
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    atOrBeforeRow: args.start.rowCursor,
  })
  const projector = projectorOf({
    options: args.options,
    metadataErrors: true,
    ...(snapshot === undefined ? {} : { start: snapshot }),
  })
  const chunks: UIMessageChunk[] = []
  let anchor: ProjectionAnchor = { position: 0, rowCursor: 0, rowHash: rowHashOf(undefined) }
  let cursor = snapshot?.rowCursor ?? 0
  for (;;) {
    const room = args.readThroughRow === undefined ? PAGE : args.readThroughRow - cursor
    if (room <= 0) break
    const limit = Math.min(PAGE, room)
    const page = await args.store.read({ streamId: args.streamId, after: cursor, limit })
    if (page.rows.length === 0) break
    let done = false
    for (const row of page.rows) {
      for (const entry of projector.push(row.event, row.cursor)) {
        if (entry.position < args.start.position) continue
        if (args.stopPosition !== undefined && entry.position >= args.stopPosition) {
          done = true
          break
        }
        chunks.push(entry.chunk)
        anchor = entry.anchor
      }
      cursor = row.cursor
      if (done) break
    }
    if (done) break
    if (page.rows.length < limit || cursor >= page.head) break
  }
  return { messages: await messagesOfChunks(chunks), anchor }
}

const wholeLogBefore = async (args: {
  store: RemoteEventStore
  streamId: string
  before: string
  limit: number
  options: UiStreamOptions
}): Promise<UIMessage[]> => {
  const whole = await projectWholeLog({
    store: args.store,
    streamId: args.streamId,
    options: args.options,
  })
  const at = whole.messages.findIndex((message) => message.id === args.before)
  const page = at === -1 ? [] : whole.messages.slice(0, at)
  return page.slice(Math.max(0, page.length - args.limit))
}

export type StoreResumePoint = { messages: UIMessage[]; resumeFrom: ResumeToken }

/** The last `last` messages without reading the rows before them. */
export const resumePointOfStore = async (args: {
  store: RemoteEventStore
  streamId: string
  last: number
  options?: StoreProjectionOptions | undefined
}): Promise<StoreResumePoint> => {
  const options = args.options ?? {}
  const fingerprint = storeFingerprintOf(options)
  const coverage = await coverageOf({ store: args.store, streamId: args.streamId, fingerprint })
  const pageable = coverage !== undefined && typeof args.store.messages === 'function'
  const covered = pageable
    ? await coveredEntries({
        store: args.store,
        streamId: args.streamId,
        fingerprint,
        coverage,
        limit: args.last,
      })
    : []
  const start: Anchor = covered[0] ?? { rowCursor: pageable ? coverage : 0, position: 0 }
  const projected = await projectMessages({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    options,
    start,
  })
  return {
    messages: projected.messages.slice(-args.last),
    resumeFrom: resumeTokenOf({
      position: projected.anchor.position,
      rowCursor: projected.anchor.rowCursor,
      anchorHash: projected.anchor.rowHash,
      fingerprint,
    }),
  }
}

/** The `limit` messages before `before`, for scrolling back. */
export const messagesBefore = async (args: {
  store: RemoteEventStore
  streamId: string
  before: string
  limit: number
  options?: StoreProjectionOptions | undefined
}): Promise<UIMessage[]> => {
  const options = args.options ?? {}
  const fingerprint = storeFingerprintOf(options)
  const coverage = await coverageOf({ store: args.store, streamId: args.streamId, fingerprint })
  if (coverage === undefined || typeof args.store.messages !== 'function')
    return wholeLogBefore({
      store: args.store,
      streamId: args.streamId,
      before: args.before,
      limit: args.limit,
      options,
    })
  const boundary = await messageAtOf({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    messageId: args.before,
  })
  if (boundary === undefined)
    return wholeLogBefore({
      store: args.store,
      streamId: args.streamId,
      before: args.before,
      limit: args.limit,
      options,
    })
  const covered = await coveredEntries({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    coverage,
    limit: args.limit,
    before: args.before,
  })
  const start: Anchor = covered[0] ?? { rowCursor: coverage, position: 0 }
  const projected = await projectMessages({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    options,
    start,
    stopPosition: boundary.position,
    readThroughRow: boundary.rowCursor + 1,
  })
  return projected.messages.slice(-args.limit)
}
