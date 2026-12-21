import { UI_MESSAGE_STREAM_HEADERS } from 'ai'

import type { RemoteEventStore } from '../streams/port'
import {
  projectorOf,
  type ProjectedChunk,
  type ProjectionAnchor,
  type ProjectionSnapshotData,
} from './projector'
import { resumePointOf, resumeFromOf, type ResumableUiChunk } from './resume-stream'
import { parseResumeToken, resumeTokenOf } from './resume-token'
import { storeFingerprintOf, type StoreProjectionOptions } from './resume-store'
import type { UiStreamOptions } from './ui-chunks'

const DEFAULT_LIMIT = 1000
const DEFAULT_TAIL_MS = 1000

type WaitArgs = { ms: number; signal?: AbortSignal | undefined }

const waitOn = (args: WaitArgs): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer)
      args.signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, args.ms)
    args.signal?.addEventListener('abort', done, { once: true })
  })

/** The newest snapshot whose message began at or before the token, if the store keeps snapshots. */
const anchorFor = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  token: { position: number; rowCursor: number } | undefined
}): Promise<{
  start: ProjectionSnapshotData | undefined
  after: number
  from?: ProjectionAnchor
}> => {
  const token = args.token
  if (token === undefined) return { start: undefined, after: 0 }
  let atOrBeforeRow = token.rowCursor
  for (;;) {
    const snapshot = await args.store.latestSnapshot?.({
      streamId: args.streamId,
      fingerprint: args.fingerprint,
      atOrBeforeRow,
    })
    if (snapshot === undefined)
      return { start: undefined, after: 0, from: { position: token.position, rowCursor: 0 } }
    if (snapshot.position <= token.position) {
      const start = snapshot.state as ProjectionSnapshotData
      return { start, after: snapshot.rowCursor, from: { position: token.position, rowCursor: 0 } }
    }
    if (snapshot.rowCursor === 0)
      return { start: undefined, after: 0, from: { position: token.position, rowCursor: 0 } }
    atOrBeforeRow = snapshot.rowCursor - 1
  }
}

const frameOf = (args: {
  entry: ProjectedChunk
  fingerprint: string
  encoder: TextEncoder
}): Uint8Array =>
  args.encoder.encode(
    `id: ${resumeTokenOf({
      position: args.entry.anchor.position,
      rowCursor: args.entry.anchor.rowCursor,
      fingerprint: args.fingerprint,
    })}\ndata: ${JSON.stringify(args.entry.chunk)}\n\n`,
  )

export type ResumableRouteOptions = {
  store: RemoteEventStore
  streamId: string
  options?: StoreProjectionOptions | undefined
  /** Ends the live tail, for example the request's abort signal. */
  signal?: AbortSignal | undefined
  /** Rows per read. Defaults to 1000. */
  limit?: number | undefined
  /** How long the tail waits before reading a quiet store again. Defaults to 1000 ms. */
  tailIntervalMs?: number | undefined
  /** Follow the store after the rows it holds now. Defaults to `true`; `false` ends the response. */
  follow?: boolean | undefined
}

/**
 * One fetch handler for a store-backed UI stream: read the token, restore the message's snapshot,
 * read the rows after it, and follow the store for the live tail.
 */
export const resumableRoute = (
  options: ResumableRouteOptions,
): ((request: Request) => Promise<Response>) => {
  const streamOptions = options.options ?? {}
  const fingerprint = storeFingerprintOf(streamOptions)
  const limit = options.limit ?? DEFAULT_LIMIT
  const tailIntervalMs = options.tailIntervalMs ?? DEFAULT_TAIL_MS

  return async (request: Request): Promise<Response> => {
    const parsed = parseResumeToken(resumeFromOf(request))
    const token =
      parsed !== undefined && parsed.fingerprint === fingerprint
        ? { position: parsed.position, rowCursor: parsed.rowCursor }
        : undefined
    const anchor = await anchorFor({
      store: options.store,
      streamId: options.streamId,
      fingerprint,
      token,
    })
    const signal = options.signal ?? request.signal
    const encoder = new TextEncoder()
    const projector = projectorOf({
      options: streamOptions,
      start: anchor.start,
      metadataErrors: true,
    })
    let cursor = anchor.after
    let closed = false

    const emit = (
      controller: ReadableStreamDefaultController<Uint8Array>,
      entries: readonly ProjectedChunk[],
    ): void => {
      for (const entry of entries) {
        if (anchor.from !== undefined && entry.position < anchor.from.position) continue
        controller.enqueue(frameOf({ entry, fingerprint, encoder }))
      }
    }

    return new Response(
      new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for (;;) {
              if (signal?.aborted === true) break
              const page = await options.store.read({
                streamId: options.streamId,
                after: cursor,
                limit,
              })
              if (page.rows.length === 0) {
                cursor = Math.max(cursor, page.head)
                break
              }
              for (const row of page.rows) emit(controller, projector.push(row.event, row.cursor))
              cursor = page.rows.at(-1)?.cursor ?? cursor
              if (cursor >= page.head) break
            }
            if (options.follow === false) {
              controller.enqueue(encoder.encode('data: [DONE]\n\n'))
              controller.close()
              return
            }
            for (;;) {
              if (signal?.aborted === true) break
              const page = await options.store.read({
                streamId: options.streamId,
                after: cursor,
                limit,
              })
              if (page.rows.length === 0) {
                await waitOn({ ms: tailIntervalMs, signal })
                continue
              }
              for (const row of page.rows) emit(controller, projector.push(row.event, row.cursor))
              cursor = page.rows.at(-1)?.cursor ?? cursor
            }
          } catch (error) {
            controller.error(error)
            return
          }
          if (!closed) controller.enqueue(encoder.encode('data: [DONE]\n\n'))
          controller.close()
        },
        cancel() {
          closed = true
        },
      }),
      { headers: UI_MESSAGE_STREAM_HEADERS },
    )
  }
}

export type { ResumableUiChunk, UiStreamOptions }
export { resumePointOf }
