import type { UIMessage, UIMessageChunk } from 'ai'

import { allRowsOf, type RemoteEventStore, type StoreMessageEntry } from '../streams/port'
import { projectorOf } from './projector'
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
      for (const entry of projector.push(row.event, row.cursor))
        if (entry.position >= earliest.position) chunks.push(entry.chunk)
      cursor = row.cursor
      if (done) break
    }
    if (cursor >= page.head) break
  }
  const messages = await messagesOfChunks(chunks)
  const ids = new Set(args.entries.map((entry) => entry.messageId))
  return messages.filter((message) => ids.has(message.id))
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

const hasIndex = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
}): Promise<boolean> => {
  if (args.store.messages === undefined) return false
  const probe = await args.store.messages({
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    limit: 1,
  })
  return probe.length > 0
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
  if (!(await hasIndex({ store: args.store, streamId: args.streamId, fingerprint }))) {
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
  const fingerprint = storeFingerprintOf(options)
  if (!(await hasIndex({ store: args.store, streamId: args.streamId, fingerprint }))) {
    const whole = await projectWholeLog({ store: args.store, streamId: args.streamId, options })
    const at = whole.messages.findIndex((message) => message.id === args.before)
    const page = at === -1 ? [] : whole.messages.slice(0, at)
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

export { messagesFrom }
