import type { UIMessage, UIMessageChunk } from 'ai'

import {
  allRowsOf,
  capabilitiesOf,
  type RemoteEventStore,
  type StoreAppendResult,
  type StoreMessageEntry,
  type StoreRow,
} from '../streams/port'
import type { RemoteStoredEvent } from '../remote/types'
import { projectorOf, type MessageStart, type ProjectionSnapshotData } from './projector'
import { messagesOfChunks } from './resume-stream'
import {
  parseResumeToken,
  projectionFingerprintOf,
  resumeTokenOf,
  type ResumeToken,
} from './resume-token'
import type { UiStreamOptions } from './ui-chunks'

export type StoreProjectionOptions = UiStreamOptions & { projectionKey?: string | undefined }

const fingerprintOf = (options: StoreProjectionOptions): string =>
  projectionFingerprintOf({ options, projectionKey: options.projectionKey })

const startOfSnapshot = (state: unknown): ProjectionSnapshotData | undefined =>
  typeof state === 'object' && state !== null ? (state as ProjectionSnapshotData) : undefined

/** The newest snapshot at or before a row, if the store keeps snapshots. */
export const snapshotBefore = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  atOrBeforeRow: number
}): Promise<ProjectionSnapshotData | undefined> => {
  if (!capabilitiesOf(args.store).snapshots) return undefined
  const snapshot = await args.store.latestSnapshot?.({
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    atOrBeforeRow: args.atOrBeforeRow,
  })
  return snapshot === undefined ? undefined : startOfSnapshot(snapshot.state)
}

type SnapshotWriter = Pick<RemoteEventStore, 'putSnapshot' | 'putMessage'>

const writeStart = (args: {
  store: SnapshotWriter
  streamId: string
  fingerprint: string
  start: MessageStart
}): Promise<void>[] => {
  const writes: Promise<void>[] = []
  if (typeof args.store.putSnapshot === 'function')
    writes.push(
      args.store.putSnapshot({
        streamId: args.streamId,
        fingerprint: args.fingerprint,
        rowCursor: args.start.anchor.rowCursor,
        position: args.start.anchor.position,
        chunkCount: args.start.snapshot.chunkCount,
        state: args.start.snapshot,
      }),
    )
  if (typeof args.store.putMessage === 'function')
    writes.push(
      args.store.putMessage({
        streamId: args.streamId,
        fingerprint: args.fingerprint,
        messageId: args.start.messageId,
        rowCursor: args.start.anchor.rowCursor,
        position: args.start.anchor.position,
        chunkCount: args.start.snapshot.chunkCount,
      }),
    )
  return writes
}

/**
 * Append rows and derive the snapshots and message entries the fast paths read. The snapshot is
 * taken before the row that opens a message and keyed by that row's cursor, so a resume reads the
 * rows after it and replays exactly the message that began there.
 */
export const appendProjection = async (args: {
  store: RemoteEventStore
  streamId: string
  rows: readonly StoreRow[]
  options: StoreProjectionOptions
}): Promise<StoreAppendResult> => {
  const result = await args.store.append({ streamId: args.streamId, rows: args.rows })
  const capabilities = capabilitiesOf(args.store)
  if (!capabilities.snapshots && !capabilities.messages) return result
  if (!result.stored) return result
  const fingerprint = fingerprintOf(args.options)
  const first = result.rows.reduce((low, row) => Math.min(low, row.cursor), Number.MAX_SAFE_INTEGER)
  const snapshot = await snapshotBefore({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    atOrBeforeRow: first - 1,
  })
  const writes: Promise<void>[] = []
  const projector = projectorOf({
    options: args.options,
    metadataErrors: true,
    ...(snapshot === undefined ? {} : { start: snapshot }),
    onMessageStart: (start) => {
      writes.push(
        ...writeStart({
          store: args.store,
          streamId: args.streamId,
          fingerprint,
          start,
        }),
      )
    },
  })
  const rows = await allRowsOf({
    store: args.store,
    streamId: args.streamId,
    after: snapshot?.rowCursor ?? 0,
  })
  for (const row of rows) projector.push(row.event, row.cursor)
  if (capabilities.snapshots && typeof args.store.putSnapshot === 'function')
    writes.push(
      args.store.putSnapshot({
        streamId: args.streamId,
        fingerprint,
        rowCursor: projector.rowCursor,
        position: projector.messageAnchor().position,
        chunkCount: projector.chunkCount,
        state: projector.snapshot(),
      }),
    )
  await Promise.all(writes)
  return result
}

const messagesFrom = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  entries: readonly StoreMessageEntry[]
  options: UiStreamOptions
  stopAfter?: number | undefined
}): Promise<UIMessage[]> => {
  const earliest = args.entries[0]
  if (earliest === undefined) return []
  const start = await snapshotBefore({
    store: args.store,
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    atOrBeforeRow: earliest.rowCursor,
  })
  let done = false
  const projector = projectorOf({
    options: args.options,
    metadataErrors: true,
    ...(start === undefined ? {} : { start }),
    onMessageStart: (message) => {
      if (args.stopAfter !== undefined && message.anchor.position > args.stopAfter) done = true
    },
  })
  const chunks: UIMessageChunk[] = []
  let cursor = start?.rowCursor ?? 0
  while (!done) {
    const page = await args.store.read({ streamId: args.streamId, after: cursor })
    if (page.rows.length === 0) break
    for (const row of page.rows) {
      for (const entry of projector.push(row.event, row.cursor)) chunks.push(entry.chunk)
      cursor = row.cursor
      if (done) break
    }
    if (cursor >= page.head) break
  }
  const messages = await messagesOfChunks(chunks)
  const ids = new Set(args.entries.map((entry) => entry.messageId))
  return messages.filter((message) => ids.has(message.id))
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
  const fingerprint = fingerprintOf(options)
  if (args.store.messages === undefined) {
    const rows = await allRowsOf({ store: args.store, streamId: args.streamId, after: 0 })
    const projector = projectorOf({ options, metadataErrors: true })
    const chunks = rows.flatMap((row) =>
      projector.push(row.event, row.cursor).map((entry) => entry.chunk),
    )
    const messages = await messagesOfChunks(chunks)
    const anchor = projector.messageAnchor()
    return {
      messages,
      resumeFrom: resumeTokenOf({ ...anchor, fingerprint }),
    }
  }
  const entries =
    (await args.store.messages?.({
      streamId: args.streamId,
      fingerprint,
      limit: args.last,
    })) ?? []
  const messages = await messagesFrom({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    entries,
    options,
  })
  const last = entries.at(-1)
  return {
    messages,
    resumeFrom: resumeTokenOf({
      position: last?.position ?? 0,
      rowCursor: last?.rowCursor ?? 0,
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
  const fingerprint = fingerprintOf(options)
  if (args.store.messages === undefined) {
    const rows = await allRowsOf({ store: args.store, streamId: args.streamId, after: 0 })
    const projector = projectorOf({ options, metadataErrors: true })
    const chunks = rows.flatMap((row) =>
      projector.push(row.event, row.cursor).map((entry) => entry.chunk),
    )
    const all = await messagesOfChunks(chunks)
    const at = all.findIndex((message) => message.id === args.before)
    const page = at === -1 ? [] : all.slice(0, at)
    return page.slice(Math.max(0, page.length - args.limit))
  }
  const entries =
    (await args.store.messages?.({
      streamId: args.streamId,
      fingerprint,
      limit: args.limit,
      before: args.before,
    })) ?? []
  return messagesFrom({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    entries,
    options,
    stopAfter: entries.at(-1)?.position,
  })
}

export const storeFingerprintOf = fingerprintOf
export const storeTokenOf = resumeTokenOf
export const storeTokenOfParsed = parseResumeToken

export type { RemoteStoredEvent }
