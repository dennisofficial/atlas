import type { UIMessage, UIMessageChunk } from 'ai'

import { allRowsOf, type RemoteEventStore, type StoreMessageEntry } from '../streams/port'
import { projectorOf, type ProjectionAnchor } from './projector'
import { messagesOfChunks } from './resume-stream'
import { resumeTokenOf, type ResumeToken } from './resume-token'
import {
  snapshotBefore,
  storeFingerprintOf,
  type StoreProjectionOptions,
} from './resume-projection'
import type { UiStreamOptions } from './ui-chunks'

const messagesFrom = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  entries: readonly StoreMessageEntry[]
  options: UiStreamOptions
  stopAfter?: number | undefined
}): Promise<{ messages: UIMessage[]; anchor: ProjectionAnchor }> => {
  const earliest = args.entries[0]
  if (earliest === undefined) return { messages: [], anchor: { position: 0, rowCursor: 0 } }
  const start = await snapshotBefore({
    store: args.store,
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    atOrBeforeRow: earliest.rowCursor,
  })
  const projector = projectorOf({
    options: args.options,
    metadataErrors: true,
    ...(start === undefined ? {} : { start }),
  })
  const chunks: UIMessageChunk[] = []
  let anchor: ProjectionAnchor = { position: 0, rowCursor: 0 }
  let cursor = start?.rowCursor ?? 0
  for (;;) {
    const page = await args.store.read({ streamId: args.streamId, after: cursor })
    if (page.rows.length === 0) break
    for (const row of page.rows) {
      for (const entry of projector.push(row.event, row.cursor))
        if (entry.position >= earliest.position) {
          chunks.push(entry.chunk)
          anchor = entry.anchor
        }
      cursor = row.cursor
    }
    if (cursor >= page.head) break
  }
  const messages = await messagesOfChunks(chunks)
  if (args.stopAfter === undefined) return { messages, anchor }
  const ids = new Set(args.entries.map((entry) => entry.messageId))
  return { messages: messages.filter((message) => ids.has(message.id)), anchor }
}

const projectWholeLog = async (args: {
  store: RemoteEventStore
  streamId: string
  options: UiStreamOptions
}): Promise<{ messages: UIMessage[]; position: number; rowCursor: number }> => {
  const rows = await allRowsOf({ store: args.store, streamId: args.streamId, after: 0 })
  const projector = projectorOf({ options: args.options, metadataErrors: true })
  const chunks = rows.flatMap((row) =>
    projector.push(row.event, row.cursor).map((entry) => entry.chunk),
  )
  const anchor = projector.messageAnchor()
  return {
    messages: await messagesOfChunks(chunks),
    position: anchor.position,
    rowCursor: anchor.rowCursor,
  }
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

const coveredEntries = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  limit: number
  before?: string | undefined
}): Promise<readonly StoreMessageEntry[]> => {
  const coverage = await coverageOf(args)
  if (coverage === undefined) return []
  const entries =
    (await args.store.messages?.({
      streamId: args.streamId,
      fingerprint: args.fingerprint,
      limit: args.limit,
      ...(args.before === undefined ? {} : { before: args.before }),
    })) ?? []
  return entries.filter((entry) => entry.rowCursor < coverage)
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
  const entries = await coveredEntries({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    limit: args.last,
  })
  if (entries.length === 0) {
    const whole = await projectWholeLog({ store: args.store, streamId: args.streamId, options })
    return {
      messages: whole.messages.slice(-args.last),
      resumeFrom: resumeTokenOf({
        position: whole.position,
        rowCursor: whole.rowCursor,
        fingerprint,
      }),
    }
  }
  const projected = await messagesFrom({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    entries,
    options,
  })
  return {
    messages: projected.messages.slice(-args.last),
    resumeFrom: resumeTokenOf({
      position: projected.anchor.position,
      rowCursor: projected.anchor.rowCursor,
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
  const entries = await coveredEntries({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    limit: args.limit,
    before: args.before,
  })
  if (entries.length === 0) {
    const whole = await projectWholeLog({ store: args.store, streamId: args.streamId, options })
    const at = whole.messages.findIndex((message) => message.id === args.before)
    const page = at === -1 ? [] : whole.messages.slice(0, at)
    return page.slice(Math.max(0, page.length - args.limit))
  }
  const projected = await messagesFrom({
    store: args.store,
    streamId: args.streamId,
    fingerprint,
    entries,
    options,
    stopAfter: entries.at(-1)?.position,
  })
  return projected.messages
}

export { messagesFrom }
