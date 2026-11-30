import {
  HOLDER_STATE_TYPES,
  chainHash,
  decodeHostState,
  foldHostState,
  initialHostState,
  isHolderStateType,
  isVisible,
  olderRowCutoffOf,
  stepVisibility,
  verifySuffix,
  windowFloorOf,
  type HostState,
  type LogHead,
  type RecordEvent,
  type ThreadId,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { CheckpointRow, ControlPlane } from '@dltech/atlas-control'

import { ERecordLoadPath, type RecordLoadMeter } from './record-load-meter'
import { readPagesOf } from './record-pages'

export type ClaimPort = {
  plane: ControlPlane
  threadId: ThreadId
  foldVersion: string
  windowed: boolean
  meter: RecordLoadMeter
  resolveBlobsOf(events: readonly RecordEvent[]): Promise<void>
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
}

export const isWindowMember = (args: {
  visibility: VisibilityState
  event: RecordEvent
}): boolean => isVisible(args.visibility, args.event) || isHolderStateType(args.event.type)

const emptyState = (threadId: ThreadId): HostState => ({ ...initialHostState, threadId })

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
  const state = port.meter.fold(() =>
    foldHostState({
      state: args.state,
      events: events.map((event) => (memberSet.has(event) ? port.resolvedEvent(event) : event)),
    }),
  )
  return { state, members }
}

const BASE_PAGE_EVENTS = 250

const readAll = (args: {
  port: ClaimPort
  afterSeq: number
  visible: boolean
  background?: boolean
}): Promise<RecordEvent[]> =>
  readPagesOf({
    plane: args.port.plane,
    threadId: args.port.threadId,
    afterSeq: args.afterSeq,
    visible: args.visible,
    ...(args.visible ? { hiddenTypes: HOLDER_STATE_TYPES } : {}),
    meter: args.port.meter,
    ...(args.background === true ? { pageSize: BASE_PAGE_EVENTS, yieldBetween: true } : {}),
    onPage: (page) => (args.visible ? args.port.resolveBlobsOf(page) : Promise.resolve()),
  })

const fullClaim = async (args: { port: ClaimPort; head: LogHead }): Promise<Claimed> => {
  const { port } = args
  const events = await readAll({ port, afterSeq: 0, visible: false })
  const { state, members } = await foldBatch({ port, state: emptyState(port.threadId), events })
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

const headOf = (event: RecordEvent): LogHead => ({ seq: event.seq, hash: chainHash(event) })

const windowFromRow = (args: {
  port: ClaimPort
  atSeq: number
  state: HostState
  suffixMembers: readonly RecordEvent[]
}): Pick<Claimed, 'floor' | 'window' | 'loadBase'> => {
  const floor = windowFloorOf(args.state)
  const window = args.suffixMembers.filter((event) => event.seq >= floor)
  if (floor > args.atSeq) return { floor, window }
  const loadBase = async (): Promise<RecordEvent[]> => {
    const stored = await readAll({
      port: args.port,
      afterSeq: floor - 1,
      visible: true,
      background: true,
    })
    return stored.filter((event) => event.seq <= args.atSeq)
  }
  return { floor, window, loadBase }
}

type RowTry =
  | { kind: 'claimed'; claimed: Claimed }
  | { kind: 'older'; cutoff: number }
  | { kind: 'unusable' }

const tryRow = async (args: {
  port: ClaimPort
  row: CheckpointRow
  head: LogHead
  rank: number
}): Promise<RowTry> => {
  const { port, row } = args
  const decoded = decodeHostState({
    json: row.state,
    digest: row.digest,
    foldVersion: row.foldVersion,
    expected: port.foldVersion,
  })
  if (decoded === undefined || decoded.atSeq !== row.atSeq) return { kind: 'unusable' }
  const suffix =
    row.atSeq >= args.head.seq ? [] : await readAll({ port, afterSeq: row.atSeq, visible: false })
  const verified = verifySuffix({
    trusted: { seq: row.atSeq, hash: row.headHash as LogHead['hash'] },
    events: suffix,
  })
  if (!verified.ok || verified.head.seq < args.head.seq) return { kind: 'unusable' }
  const cutoff = olderRowCutoffOf(suffix)
  if (cutoff !== undefined && row.atSeq > cutoff) return { kind: 'older', cutoff }
  const { state, members } = await foldBatch({ port, state: decoded, events: suffix })
  return {
    kind: 'claimed',
    claimed: {
      state,
      ...windowFromRow({ port, atSeq: row.atSeq, state, suffixMembers: members }),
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
  for (const [rank, row] of read.rows.entries()) {
    if (cutoff !== undefined && row.atSeq > cutoff) continue
    const tried = await tryRow({ port, row, head: read.head, rank })
    if (tried.kind === 'claimed') return tried.claimed
    if (tried.kind === 'older') cutoff = tried.cutoff
  }
  return fullClaim({ port, head: read.head })
}
