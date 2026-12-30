import {
  HOLDER_STATE_TYPES,
  decodeHostState,
  foldFrameOf,
  foldHostState,
  initialHostState,
  isHolderStateType,
  isSurviving,
  isVisible,
  LOOPLESS_TYPES,
  olderRowCutoffOf,
  stepVisibility,
  verifySuffix,
  windowFloorOf,
  type HostState,
  type LogHead,
  type PluginViewFold,
  type RecordEvent,
  type RecordEventType,
  type ThreadId,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { CheckpointHeader, CheckpointRow, ControlPlane } from '@dltech/atlas-control'

import { nativeChainHash, nativeSha256Hex } from './native-hash'
import { ERecordLoadPath, type RecordLoadMeter, type RecordLoadReport } from './record-load-meter'
import { checkpointRowOf } from './record-checkpoint-row'
import { resolveSpilledFacts } from './record-claim-facts'
import { ContextPrefetch, contextFrom, type ContextRead } from './record-context-prefetch'
import { readPagesOf } from './record-pages'
import { readSlicesOf } from './record-slices'

export type ClaimPort = {
  plane: ControlPlane
  threadId: ThreadId
  foldVersion: string
  views: readonly PluginViewFold[]
  windowed: boolean
  prefetchContext?: boolean | undefined
  onRestoreResults?: ((events: readonly RecordEvent[]) => void) | undefined
  meter: RecordLoadMeter
  onContextRead?: ((report: RecordLoadReport) => void) | undefined
  resolveBlobsOf(events: readonly RecordEvent[], meter?: RecordLoadMeter): Promise<void>
  resolvedEvent(event: RecordEvent): RecordEvent
}

export type Claimed = {
  state: HostState
  floor: number
  window: RecordEvent[]
  head: LogHead
  path: ERecordLoadPath
  checkpointAtSeq: number
  suffixEvents: number
  folded: boolean
  loadBase?: (() => Promise<RecordEvent[]>) | undefined
  loadContext?: (() => Promise<RecordEvent[]>) | undefined
}

export const isWindowMember = (args: {
  visibility: VisibilityState
  event: RecordEvent
}): boolean => isVisible(args.visibility, args.event) || isHolderStateType(args.event.type)

const emptyState = (threadId: ThreadId): HostState => ({ ...initialHostState, threadId })

const FOLD_SLICE_EVENTS = 500

const yieldToLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

const foldBatch = async (args: {
  port: ClaimPort
  state: HostState
  events: readonly RecordEvent[]
}): Promise<{ state: HostState; members: RecordEvent[] }> => {
  const { port, events } = args
  const visibility = events.reduce(stepVisibility, args.state.visibility)
  const members = events.filter((event) => isWindowMember({ visibility, event }))
  await port.resolveBlobsOf(members)
  const memberSet = new Set(members)
  const frame = foldFrameOf({ state: args.state, events })
  let state = args.state
  for (let from = 0; from < events.length; from += FOLD_SLICE_EVENTS) {
    if (from > 0) await yieldToLoop()
    const slice = events.slice(from, from + FOLD_SLICE_EVENTS)
    state = port.meter.fold(() =>
      foldHostState({
        state,
        frame,
        views: port.views,
        events: slice.map((event) => (memberSet.has(event) ? port.resolvedEvent(event) : event)),
      }),
    )
  }
  return { state, members }
}

export const CLAIM_PAGE_EVENTS = 250
export const CLAIM_PAGE_BYTES = 512 * 1024

const readAll = (args: {
  port: ClaimPort
  afterSeq: number
  visible: boolean
  holderTypes?: boolean
  throughSeq?: number | undefined
  excludeTypes?: readonly RecordEventType[] | undefined
  resolveBlobs?: boolean
  visibility?: VisibilityState | undefined
}): Promise<RecordEvent[]> => {
  const read = {
    plane: args.port.plane,
    threadId: args.port.threadId,
    afterSeq: args.afterSeq,
    visible: args.visible,
    ...(args.visible && args.holderTypes !== false ? { hiddenTypes: HOLDER_STATE_TYPES } : {}),
    ...(args.excludeTypes === undefined ? {} : { excludeTypes: args.excludeTypes }),
    meter: args.port.meter,
    pageSize: CLAIM_PAGE_EVENTS,
    maxPageBytes: CLAIM_PAGE_BYTES,
    yieldBetween: true,
    onPage: (page: readonly RecordEvent[]) =>
      args.visible && args.resolveBlobs !== false
        ? args.port.resolveBlobsOf(page, args.port.meter)
        : Promise.resolve(),
  }
  return args.throughSeq === undefined
    ? readPagesOf(read)
    : readSlicesOf({
        ...read,
        throughSeq: args.throughSeq,
        minSliceSeqs: CLAIM_PAGE_EVENTS,
        visibility: args.visibility,
      })
}

const fullClaim = async (args: { port: ClaimPort; head: LogHead }): Promise<Claimed> => {
  const { port } = args
  const events = await readAll({ port, afterSeq: 0, visible: false })
  const { state, members } = await foldBatch({ port, state: emptyState(port.threadId), events })
  if (port.onRestoreResults !== undefined) {
    const results = events.filter(
      (event) => event.type === 'tool-result' && isSurviving(state.visibility, event),
    )
    await port.resolveBlobsOf(results)
    port.onRestoreResults(results.map((event) => port.resolvedEvent(event)))
  }
  const floor = port.windowed ? windowFloorOf(state) : 1
  const last = events[events.length - 1]
  return {
    state,
    floor,
    window: members.filter((event) => event.seq >= floor),
    head: last === undefined || last.seq <= args.head.seq ? args.head : headOf(last),
    path: ERecordLoadPath.Cold,
    checkpointAtSeq: 0,
    suffixEvents: events.length,
    folded: true,
  }
}

const headOf = (event: RecordEvent): LogHead => ({ seq: event.seq, hash: nativeChainHash(event) })

const contextReadOf =
  (args: { port: ClaimPort; atSeq: number; state: HostState }): ContextRead =>
  (read) =>
    readAll({
      port: { ...args.port, meter: read.meter },
      afterSeq: read.floor - 1,
      visible: true,
      holderTypes: false,
      excludeTypes: LOOPLESS_TYPES,
      throughSeq: args.atSeq,
      resolveBlobs: read.resolveBlobs,
      visibility: args.state.visibility,
    })

const prefetchOf = (args: {
  port: ClaimPort
  atSeq: number
  state: HostState
}): ContextPrefetch | undefined => {
  const floor = windowFloorOf(args.state)
  if (args.port.prefetchContext !== true || floor > args.atSeq) return undefined
  return new ContextPrefetch({
    floor,
    read: contextReadOf(args),
    fork: () => args.port.meter.fork(),
  })
}

const windowFromRow = (args: {
  port: ClaimPort
  atSeq: number
  state: HostState
  suffixMembers: readonly RecordEvent[]
  prefetch: ContextPrefetch | undefined
}): Pick<Claimed, 'floor' | 'window' | 'loadBase' | 'loadContext'> => {
  const floor = windowFloorOf(args.state)
  const window = args.suffixMembers.filter((event) => event.seq >= floor)
  if (floor > args.atSeq) return { floor, window }
  const loadBase = async (): Promise<RecordEvent[]> => {
    return await readAll({
      port: args.port,
      afterSeq: floor - 1,
      visible: true,
      throughSeq: args.atSeq,
    })
  }
  const { port } = args
  const loadContext = (): Promise<RecordEvent[]> =>
    contextFrom({
      floor,
      prefetch: args.prefetch,
      read: contextReadOf(args),
      fork: () => port.meter.fork(),
      resolveBlobsOf: (events, meter) => port.resolveBlobsOf(events, meter),
      onRead: (meter) => port.onContextRead?.(meter.report(ERecordLoadPath.Checkpoint)),
    })
  return { floor, window, loadBase, loadContext }
}

type RowTry =
  | { kind: 'claimed'; claimed: Claimed }
  | { kind: 'older'; cutoff: number }
  | { kind: 'unusable' }

const tryRow = async (args: {
  port: ClaimPort
  header: CheckpointHeader
  newest: CheckpointRow | undefined
  head: LogHead
  rank: number
}): Promise<RowTry> => {
  const { port, header, newest } = args
  const row = await checkpointRowOf({ plane: port.plane, meter: port.meter, header, newest })
  if (row === undefined) return { kind: 'unusable' }
  const decoded = decodeHostState({
    json: row.state,
    digest: row.digest,
    foldVersion: row.foldVersion,
    expected: port.foldVersion,
    sha256: nativeSha256Hex,
  })
  if (decoded === undefined || decoded.atSeq !== row.atSeq) return { kind: 'unusable' }
  const prefetch = prefetchOf({ port, atSeq: row.atSeq, state: decoded })
  const suffix =
    row.atSeq >= args.head.seq ? [] : await readAll({ port, afterSeq: row.atSeq, visible: false })
  const verified = verifySuffix({
    trusted: { seq: row.atSeq, hash: row.headHash as LogHead['hash'] },
    events: suffix,
    hashOf: nativeChainHash,
  })
  if (!verified.ok || verified.head.seq < args.head.seq) return { kind: 'unusable' }
  const cutoff = olderRowCutoffOf(suffix)
  if (cutoff !== undefined && row.atSeq > cutoff) return { kind: 'older', cutoff }
  const factsResolved = await resolveSpilledFacts({ port, state: decoded })
  if (factsResolved === undefined) return { kind: 'unusable' }
  const { state, members } = await foldBatch({ port, state: factsResolved, events: suffix })
  return {
    kind: 'claimed',
    claimed: {
      state,
      ...windowFromRow({ port, atSeq: row.atSeq, state, suffixMembers: members, prefetch }),
      head: verified.head,
      path: args.rank === 0 ? ERecordLoadPath.Checkpoint : ERecordLoadPath.CheckpointOlder,
      checkpointAtSeq: row.atSeq,
      suffixEvents: suffix.length,
      folded: false,
    },
  }
}

export const claimRecord = async (port: ClaimPort): Promise<Claimed> => {
  if (!port.windowed) {
    const head = await port.meter.head(() => port.plane.head({ threadId: port.threadId }))
    return fullClaim({ port, head })
  }
  const read = await port.meter.head(() =>
    port.plane.readCheckpoints({ threadId: port.threadId, foldVersion: port.foldVersion }),
  )
  let cutoff: number | undefined
  for (const [rank, header] of read.rows.entries()) {
    if (cutoff !== undefined && header.atSeq > cutoff) continue
    const tried = await tryRow({
      port,
      header,
      newest: read.newest,
      head: read.head,
      rank,
    })
    if (tried.kind === 'claimed') return tried.claimed
    if (tried.kind === 'older') cutoff = tried.cutoff
  }
  return fullClaim({ port, head: read.head })
}
