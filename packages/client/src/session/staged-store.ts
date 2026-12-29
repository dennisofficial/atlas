import { withSendState, type ESendState, type StagedInput } from '../stream/outgoing-messages'

const NO_CLIENT_IDS: readonly string[] = []

const NO_HANDLED: ReadonlySet<string> = new Set()

export type StagedStore<TStaged extends StagedInput> = {
  stagedOf: (sessionId: string) => readonly TStaged[]
  sentClientIdsOf: (sessionId: string) => readonly string[]
  stage: (args: { sessionId: string; message: TStaged }) => void
  markSendState: (args: { sessionId: string; clientId: string; sendState: ESendState }) => void
  settle: (args: { sessionId: string; clientIds: ReadonlySet<string> }) => void
  handledQuickStopsOf: (sessionId: string) => ReadonlySet<string>
  rememberHandledQuickStops: (args: {
    sessionId: string
    rewindEventIds: readonly string[]
  }) => void
  subscribe: (args: { sessionId: string; listener: () => void }) => () => void
}

export const createStagedStore = <TStaged extends StagedInput>(): StagedStore<TStaged> => {
  const nothingStaged: readonly TStaged[] = []
  const entries = new Map<string, readonly TStaged[]>()
  const sent = new Map<string, readonly string[]>()
  const handled = new Map<string, ReadonlySet<string>>()
  const listeners = new Map<string, Set<() => void>>()

  const emit = (sessionId: string): void => {
    for (const listener of [...(listeners.get(sessionId) ?? [])]) listener()
  }

  const stagedOf = (sessionId: string): readonly TStaged[] =>
    entries.get(sessionId) ?? nothingStaged

  const sentClientIdsOf = (sessionId: string): readonly string[] =>
    sent.get(sessionId) ?? NO_CLIENT_IDS

  const handledQuickStopsOf = (sessionId: string): ReadonlySet<string> =>
    handled.get(sessionId) ?? NO_HANDLED

  return {
    stagedOf,
    sentClientIdsOf,
    handledQuickStopsOf,
    stage: ({ sessionId, message }) => {
      entries.set(sessionId, [...stagedOf(sessionId), message])
      sent.set(sessionId, [...sentClientIdsOf(sessionId), message.clientId])
      emit(sessionId)
    },
    markSendState: ({ sessionId, clientId, sendState }) => {
      const current = stagedOf(sessionId)
      if (!current.some((entry) => entry.clientId === clientId)) return
      entries.set(sessionId, withSendState({ staged: current, clientId, sendState }))
      emit(sessionId)
    },
    settle: ({ sessionId, clientIds }) => {
      const current = stagedOf(sessionId)
      const kept = current.filter((entry) => !clientIds.has(entry.clientId))
      if (kept.length === current.length) return
      entries.set(sessionId, kept)
      emit(sessionId)
    },
    rememberHandledQuickStops: ({ sessionId, rewindEventIds }) => {
      handled.set(sessionId, new Set([...handledQuickStopsOf(sessionId), ...rewindEventIds]))
    },
    subscribe: ({ sessionId, listener }) => {
      const held = listeners.get(sessionId) ?? new Set<() => void>()
      listeners.set(sessionId, held)
      held.add(listener)
      return () => {
        held.delete(listener)
        if (held.size === 0) listeners.delete(sessionId)
      }
    },
  }
}
