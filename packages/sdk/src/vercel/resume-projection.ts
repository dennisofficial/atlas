import type { RemoteEventStore, StoreAppendResult, StoreRow, StoreSnapshot } from '../streams/port'
import { allRowsOf, capabilitiesOf } from '../streams/port'
import { projectorOf, type MessageStart, type ProjectionSnapshotData } from './projector'
import { projectionFingerprintOf } from './resume-token'
import type { UiStreamOptions } from './ui-chunks'

export type StoreProjectionOptions = UiStreamOptions & { projectionKey?: string | undefined }

export const storeFingerprintOf = (options: StoreProjectionOptions): string =>
  projectionFingerprintOf({ options, projectionKey: options.projectionKey })

export const startOfSnapshot = (state: unknown): ProjectionSnapshotData | undefined =>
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

const writeStart = (args: {
  store: RemoteEventStore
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
        kind: 'start',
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

const deriveProjection = async (args: {
  store: RemoteEventStore
  streamId: string
  fingerprint: string
  first: number
  options: StoreProjectionOptions
  capabilities: { snapshots: boolean; messages: boolean; coverage: boolean }
}): Promise<void> => {
  const snapshot = await snapshotBefore({
    store: args.store,
    streamId: args.streamId,
    fingerprint: args.fingerprint,
    atOrBeforeRow: args.first - 1,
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
          fingerprint: args.fingerprint,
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
  if (args.capabilities.snapshots && typeof args.store.putSnapshot === 'function')
    writes.push(
      args.store.putSnapshot({
        streamId: args.streamId,
        fingerprint: args.fingerprint,
        kind: 'head',
        rowCursor: projector.rowCursor,
        position: projector.messageAnchor().position,
        chunkCount: projector.chunkCount,
        state: projector.snapshot(),
      }),
    )
  await Promise.all(writes)
  if (args.capabilities.coverage && typeof args.store.putCoverage === 'function')
    await args.store.putCoverage({
      streamId: args.streamId,
      fingerprint: args.fingerprint,
      rowCursor: projector.rowCursor,
    })
}

/** Append rows and derive the snapshots and message entries the fast paths read; every write is idempotent, so a retry repairs one that failed. */
export const appendProjection = async (args: {
  store: RemoteEventStore
  streamId: string
  rows: readonly StoreRow[]
  options: StoreProjectionOptions
}): Promise<StoreAppendResult> => {
  const result = await args.store.append({ streamId: args.streamId, rows: args.rows })
  const capabilities = capabilitiesOf(args.store)
  if (!capabilities.snapshots && !capabilities.messages) return result
  if (args.rows.length === 0) return result
  const first = result.rows.reduce((low, row) => Math.min(low, row.cursor), Number.MAX_SAFE_INTEGER)
  await deriveProjection({
    store: args.store,
    streamId: args.streamId,
    fingerprint: storeFingerprintOf(args.options),
    first,
    options: args.options,
    capabilities,
  })
  return result
}

export type { StoreSnapshot }
