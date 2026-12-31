import type {
  FailureMessageState,
  PendingInputsState,
  SessionViewState,
  RecordEvent,
  VisibilityState,
} from '@dltech/atlas-core'

import type { QuickStopState } from '../session/quick-stop-state'
import type { SessionArchiveState } from './session-log-gc'
import type { SessionCursor } from './session-window'

export const SESSION_LOG_STRUCTURE_VERSION = 10

export type SessionLogSnapshot = {
  version: number
  cursor: SessionCursor | undefined
  visibility: VisibilityState
  pending: PendingInputsState
  view: SessionViewState
  viewKey: string
  failureMessage: FailureMessageState
  durable: readonly RecordEvent[]
  commandLog: readonly RecordEvent[]
  quickStops?: QuickStopState | undefined
  throughSeq: number
  foldedThrough?: number | undefined
  completeFrom: number
}

export type SessionLog = {
  appendPage(args: {
    sessionId: string
    events: readonly RecordEvent[]
    head?: SessionCursor | undefined
  }): Promise<void>
  readRange(args: {
    sessionId: string
    fromSeq: number
    toSeq: number
  }): Promise<readonly RecordEvent[]>
  readTail(args: { sessionId: string; count: number }): Promise<readonly RecordEvent[]>
  readBefore(args: {
    sessionId: string
    seq: number
    count: number
  }): Promise<readonly RecordEvent[]>
  loadSnapshot(sessionId: string): Promise<SessionLogSnapshot | undefined>
  saveSnapshot(args: { sessionId: string; snapshot: SessionLogSnapshot }): Promise<void>
  deleteSession(sessionId: string): Promise<void>
  listSessions(): Promise<readonly string[]>
  collectArchived?(args: { sessions: readonly SessionArchiveState[]; now: number }): Promise<void>
  clear(): Promise<void>
  storeId?(): Promise<string | undefined>
}

export const newStoreId = (): string => globalThis.crypto.randomUUID()

export const higherCursorOf = (
  left: SessionCursor | undefined,
  right: SessionCursor | undefined,
): SessionCursor | undefined => {
  if (left === undefined) return right
  if (right === undefined) return left
  return right.seq > left.seq ? right : left
}

type Held = { events: Map<number, RecordEvent>; snapshot: SessionLogSnapshot | undefined }

export const memorySessionLog = (): SessionLog & { saveCount: () => number } => {
  const held = new Map<string, Held>()
  let saves = 0
  const of = (sessionId: string): Held => {
    const existing = held.get(sessionId)
    if (existing !== undefined) return existing
    const created: Held = { events: new Map(), snapshot: undefined }
    held.set(sessionId, created)
    return created
  }
  const seqs = (sessionId: string): number[] =>
    [...of(sessionId).events.keys()].sort((a, b) => a - b)
  const pick = (sessionId: string, seqsAt: readonly number[]): readonly RecordEvent[] =>
    seqsAt.flatMap((seq) => {
      const event = held.get(sessionId)?.events.get(seq)
      return event === undefined ? [] : [event]
    })

  return {
    appendPage: ({ sessionId, events }) => {
      const store = of(sessionId)
      for (const event of events) store.events.set(event.seq, event)
      return Promise.resolve()
    },
    readRange: ({ sessionId, fromSeq, toSeq }) =>
      Promise.resolve(
        pick(
          sessionId,
          seqs(sessionId).filter((seq) => seq >= fromSeq && seq <= toSeq),
        ),
      ),
    readTail: ({ sessionId, count }) =>
      Promise.resolve(pick(sessionId, seqs(sessionId).slice(-count))),
    readBefore: ({ sessionId, seq, count }) =>
      Promise.resolve(
        pick(
          sessionId,
          seqs(sessionId)
            .filter((at) => at < seq)
            .slice(-count),
        ),
      ),
    loadSnapshot: (sessionId) => Promise.resolve(held.get(sessionId)?.snapshot),
    saveSnapshot: ({ sessionId, snapshot }) => {
      saves += 1
      of(sessionId).snapshot = snapshot
      return Promise.resolve()
    },
    deleteSession: (sessionId) => {
      held.delete(sessionId)
      return Promise.resolve()
    },
    listSessions: () => Promise.resolve([...held.keys()]),
    clear: () => {
      held.clear()
      return Promise.resolve()
    },
    saveCount: () => saves,
  }
}
