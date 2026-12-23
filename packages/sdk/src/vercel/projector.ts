import type { UIMessageChunk } from 'ai'

import { iteratorOf } from './event-iterator'
import { handle, mayStartMessage } from './live-stream'
import { dataOfState, emptyState, stateOfData, type LiveStateData } from './live-state'
import { advanceMessageIdentity, startOfStream, type MessageIdentity } from '../message-identity'
import { textStreamOf, type RedactStreamData } from '../redact-stream'
import { rowHashOf } from './row-hash'
import type { UiStreamOptions } from './ui-chunks'

export const PROJECTION_VERSION = 4

const OPENING_MESSAGE_ID = 'atlas-stream-start'
const GENESIS_ROW = rowHashOf(undefined)

/** A projector as plain JSON, with the row and chunk it was taken at. */
export type ProjectionSnapshotData = {
  version: number
  state: LiveStateData
  redact: RedactStreamData | undefined
  opened: boolean
  identity: MessageIdentity
  chunkCount: number
  rowCursor: number
  position: number
  /** The content hash of the row at `rowCursor`; with `rowCursor` it names the store the snapshot came from. */
  rowHash: string
}

/** Where a message began: its chunk position, the last row before its snapshot, and that row's hash. */
export type ProjectionAnchor = { position: number; rowCursor: number; rowHash: string }

export type ProjectedChunk = { chunk: UIMessageChunk; position: number; anchor: ProjectionAnchor }

export type MessageStart = {
  snapshot: ProjectionSnapshotData
  anchor: ProjectionAnchor
  messageId: string
}

export type Projector = {
  push(item: { type: string }, cursor?: number | undefined): ProjectedChunk[]
  finish(): ProjectedChunk[]
  snapshot(): ProjectionSnapshotData
  /** The chunk position and snapshot row of the message currently open. */
  messageAnchor(): ProjectionAnchor
  readonly chunkCount: number
  readonly rowCursor: number
}

const toMetadata = (chunk: UIMessageChunk): UIMessageChunk =>
  chunk.type === 'error'
    ? { type: 'message-metadata', messageMetadata: { error: chunk.errorText } }
    : chunk

/** The state a resumed projection starts from. A fingerprint mismatch is the caller's to reject. */
export const projectorOf = (args: {
  options: UiStreamOptions
  start?: ProjectionSnapshotData | undefined
  /** Map an `error` chunk to `message-metadata`, as the resumable SSE stream needs. */
  metadataErrors?: boolean | undefined
  onMessageStart?: ((start: MessageStart) => void) | undefined
}): Projector => {
  const start = args.start
  const state = start === undefined ? emptyState() : stateOfData(start.state)
  const stream = textStreamOf(args.options.redact)
  stream.restore?.(start?.redact)
  let opened = start?.opened ?? false
  let identity = start?.identity ?? startOfStream()
  let chunkCount = start?.chunkCount ?? 0
  let rowCursor = start?.rowCursor ?? 0
  let rowHash = start?.rowHash ?? GENESIS_ROW
  let anchor: ProjectionAnchor = {
    position: start?.position ?? 0,
    rowCursor: start?.rowCursor ?? 0,
    rowHash: start?.rowHash ?? GENESIS_ROW,
  }

  const snapshot = (): ProjectionSnapshotData => ({
    version: PROJECTION_VERSION,
    state: dataOfState(state),
    redact: stream.snapshot?.(),
    opened,
    identity,
    chunkCount,
    rowCursor,
    position: anchor.position,
    rowHash,
  })

  const emit = (item: { type: string }, cursor: number | undefined): ProjectedChunk[] => {
    const couldStart = mayStartMessage({ state, item, options: args.options }) || !opened
    const before = couldStart ? snapshot() : undefined
    const cursorBefore = rowCursor
    const hashBefore = rowHash
    const raw = handle({ state, item, options: args.options, stream })
    const prepared: UIMessageChunk[] = []
    for (const chunk of raw) {
      const mapped = args.metadataErrors === true ? toMetadata(chunk) : chunk
      if (!opened) {
        if (mapped.type !== 'start' || mapped.messageId === undefined)
          prepared.push({ type: 'start', messageId: OPENING_MESSAGE_ID })
        opened = true
      }
      prepared.push(mapped)
    }
    const out: ProjectedChunk[] = []
    for (const chunk of prepared) {
      const previousId = identity.messageId
      identity = advanceMessageIdentity({ identity, chunk, position: chunkCount })
      const began = identity.messageId !== previousId && chunk.type === 'start'
      if (began) {
        anchor = {
          position: identity.resumeFrom,
          rowCursor: cursor === undefined ? 0 : cursorBefore,
          rowHash: cursor === undefined ? GENESIS_ROW : hashBefore,
        }
        if (before !== undefined)
          args.onMessageStart?.({
            snapshot: { ...before, position: anchor.position },
            anchor,
            messageId: identity.messageId,
          })
      }
      out.push({ chunk, position: chunkCount, anchor })
      chunkCount += 1
    }
    if (cursor !== undefined) {
      rowCursor = cursor
      rowHash = rowHashOf(item)
    }
    return out
  }

  return {
    push: (item, cursor) => emit(item, cursor),
    finish: () => emit({ type: 'turn-end' }, undefined),
    snapshot,
    messageAnchor: () => anchor,
    get chunkCount() {
      return chunkCount
    },
    get rowCursor() {
      return rowCursor
    },
  }
}

export const liveStreamOf = (args: {
  events: AsyncIterable<{ type: string }> | Iterable<{ type: string }>
  options: UiStreamOptions
  flushAtEnd: boolean
  start?: ProjectionSnapshotData | undefined
  onMessageStart?: ((start: MessageStart) => void) | undefined
}): ReadableStream<UIMessageChunk> => {
  const projector = projectorOf({
    options: args.options,
    start: args.start,
    onMessageStart: args.onMessageStart,
  })
  const iterator = iteratorOf(args.events)
  let cancelled = false
  return new ReadableStream<UIMessageChunk>({
    async start(controller) {
      try {
        while (!cancelled) {
          const next = await iterator.next()
          if (next.done === true) break
          for (const entry of projector.push(next.value)) controller.enqueue(entry.chunk)
        }
        if (args.flushAtEnd) for (const entry of projector.finish()) controller.enqueue(entry.chunk)
        controller.close()
      } catch (error) {
        controller.error(error)
      }
    },
    async cancel() {
      cancelled = true
      await iterator.return?.()
    },
  })
}

/** Map a live event iterable to UI message chunks, ending when the iterable ends. */
export const liveStream = (
  events: AsyncIterable<{ type: string }> | Iterable<{ type: string }>,
  options: UiStreamOptions,
): ReadableStream<UIMessageChunk> => liveStreamOf({ events, options, flushAtEnd: true })

/** Project a whole log without closing its open message: a prefix of what a longer log would draw. */
export const logPrefixStream = (
  events: AsyncIterable<{ type: string }> | Iterable<{ type: string }>,
  options: UiStreamOptions,
): ReadableStream<UIMessageChunk> => liveStreamOf({ events, options, flushAtEnd: false })
