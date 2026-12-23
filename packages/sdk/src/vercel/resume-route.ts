import { UI_MESSAGE_STREAM_HEADERS } from 'ai'

import type { RemoteEventStore } from '../streams/port'
import { headOf } from '../streams/port'
import { projectorOf, type ProjectedChunk, type ProjectionSnapshotData } from './projector'
import { resumePointOf, resumeFromOf, type ResumableUiChunk } from './resume-stream'
import { parseResumeToken, resumeTokenOf } from './resume-token'
import {
  startOfSnapshot,
  storeFingerprintOf,
  type StoreProjectionOptions,
} from './resume-projection'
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

const anchorFor = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  token: { position: number; rowCursor: number; anchorHash: string } | undefined
}): Promise<{ start: ProjectionSnapshotData | undefined; after: number; floor: number }> => {
  const token = args.token
  if (token === undefined || typeof args.store.snapshotAt !== 'function')
    return { start: undefined, after: 0, floor: 0 }
  const snapshot = await args.store.snapshotAt({
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    rowCursor: token.rowCursor,
    position: token.position,
  })
  const start = snapshot === undefined ? undefined : startOfSnapshot(snapshot.state)
  if (snapshot === undefined || start === undefined || snapshot.kind === 'head')
    return { start: undefined, after: 0, floor: 0 }
  if (start.rowHash !== token.anchorHash) return { start: undefined, after: 0, floor: 0 }
  const head = await headOf({ store: args.store, streamId: args.streamId })
  if (snapshot.rowCursor > head) return { start: undefined, after: 0, floor: 0 }
  return { start, after: snapshot.rowCursor, floor: token.position }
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
      anchorHash: args.entry.anchor.rowHash,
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
        ? { position: parsed.position, rowCursor: parsed.rowCursor, anchorHash: parsed.anchorHash }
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
        if (entry.position < anchor.floor) continue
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
              if (page.rows.length === 0) break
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
