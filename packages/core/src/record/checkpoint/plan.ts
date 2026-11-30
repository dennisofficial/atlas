import { verifySuffix, type LogHead } from '../chain'
import type { RecordEvent } from '../event'
import { owesEndingOf } from '../loop-state'
import { pendingMessagesOf, pendingNoticesOf } from '../pending-inputs'
import type { HostState } from './host-state'
import { loopFloorOf } from './folds/f02-loop'
import { turnFloorOf } from './folds/f05-turn'

export const MIN_CHECKPOINT_EVENTS = 256
export const CHECKPOINT_EVERY_EVENTS = 500
export const CHECKPOINT_EVERY_BYTES = 4 * 1024 * 1024
export const MAX_CHECKPOINT_BYTES = 1024 * 1024
export const INLINE_VALUE_BYTES = 8 * 1024
export const INLINE_FACT_BYTES = 512
export const DEEP_ROW_DISTANCE = 1000
export const KEPT_CHECKPOINT_ROWS = 3

export const editsHistory = (event: RecordEvent): boolean =>
  event.type === 'history-rewound' || event.type === 'history-summarised'

export type CheckpointAnchor = { atSeq: number; headHash: string }

export const canUseCheckpoint = (args: {
  row: CheckpointAnchor
  head: LogHead
  events: readonly RecordEvent[]
}): boolean => {
  const { row, head, events } = args
  if (row.atSeq > head.seq) return false
  if (events.some(editsHistory)) return false
  const verified = verifySuffix({
    trusted: { seq: row.atSeq, hash: row.headHash as LogHead['hash'] },
    events,
  })
  return verified.ok && verified.head.seq === head.seq && verified.head.hash === head.hash
}

export const olderRowCutoffOf = (events: readonly RecordEvent[]): number | undefined => {
  let cutoff: number | undefined
  for (const event of events) {
    const low =
      event.type === 'history-rewound'
        ? event.toSeq
        : event.type === 'history-summarised'
          ? event.fromSeq - 1
          : undefined
    if (low !== undefined && (cutoff === undefined || low < cutoff)) cutoff = low
  }
  return cutoff
}

export const shouldCheckpoint = (args: {
  lastAtSeq: number
  head: LogHead
  eventsSince: number
  bytesSince: number
  totalEvents: number
}): boolean => {
  if (args.totalEvents < MIN_CHECKPOINT_EVENTS) return false
  if (args.head.seq <= args.lastAtSeq) return false
  return args.eventsSince >= CHECKPOINT_EVERY_EVENTS || args.bytesSince >= CHECKPOINT_EVERY_BYTES
}

export const windowFloorOf = (state: HostState): number => {
  const floors = [
    state.loop.contextFromSeq ?? 1,
    loopFloorOf(state.loop),
    state.book.userSaidSeq === 0 ? 1 : state.book.userSaidSeq,
    turnFloorOf(state.turn),
  ].filter((floor): floor is number => floor !== undefined)
  return Math.max(1, Math.min(...floors))
}

export const pendingInputCountOf = (state: HostState): number =>
  pendingMessagesOf(state.pending).length + pendingNoticesOf(state.pending).length

export const childSummaryOf = (
  state: HostState,
): { pendingInputs: number; owesEnding: boolean } => ({
  pendingInputs: pendingInputCountOf(state),
  owesEnding: owesEndingOf(state.loop.state),
})
