import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import type { Attachment, PendingInputsState, RecordEvent } from '@dltech/atlas-core'
import {
  withdrawOwnedInboxIdsOf,
  withdrawStore,
  type WithdrawIntent,
} from '@dltech/atlas-client/session'
import {
  ALREADY_SENT_REASON,
  EStagedOutcome,
  stagedOutcomesOf,
  stagedPlacementOf,
  stagedWithdrawOwnedIdsOf,
} from '@dltech/atlas-client/stream'

import type { SessionStagedStore, StagedMessage } from './staged-store'

export type { StagedMessage }

export type StagedState = {
  staged: readonly StagedMessage[]
  queue: readonly StagedMessage[]
  transcript: readonly StagedMessage[]
  refused: readonly StagedMessage[]
  stage: (message: StagedMessage) => void
  settle: (clientIds: ReadonlySet<string>) => void
  withdraw: (clientId: string) => StagedMessage | null
}

export function useStagedMessages(args: {
  store: SessionStagedStore
  sessionId: string
  events: readonly RecordEvent[]
  pending: PendingInputsState
  working: boolean
  onRestore: (args: {
    text: string
    attachments: readonly Attachment[]
    reason: string | undefined
  }) => void
}): StagedState {
  const { store, sessionId, events, pending, working } = args
  const subscribeStaged = useCallback(
    (listener: () => void) => store.subscribe({ sessionId, listener }),
    [store, sessionId],
  )
  const getStaged = useCallback(() => store.stagedOf(sessionId), [store, sessionId])
  const staged = useSyncExternalStore(subscribeStaged, getStaged, getStaged)
  const handled = useRef(new Set<string>())
  const [refused, setRefused] = useState<readonly StagedMessage[]>(() => [])
  const restore = useRef(args.onRestore)
  restore.current = args.onRestore
  const subscribe = useCallback(
    (listener: () => void) => withdrawStore.subscribe({ sessionId, listener }),
    [sessionId],
  )
  const getIntents = useCallback(() => withdrawStore.intentsOf(sessionId), [sessionId])
  const intents = useSyncExternalStore<readonly WithdrawIntent[]>(subscribe, getIntents, getIntents)

  useEffect(() => {
    handled.current = new Set()
    setRefused([])
  }, [sessionId])

  const stage = useCallback(
    (message: StagedMessage) => {
      store.stage({ sessionId, message })
      setRefused((current) => current.filter((entry) => entry.text !== message.text))
    },
    [store, sessionId],
  )

  const withdraw = useCallback(
    (clientId: string): StagedMessage | null => {
      const found = store.stagedOf(sessionId).find((entry) => entry.clientId === clientId)
      if (found === undefined) return null
      store.settle({ sessionId, clientIds: new Set([clientId]) })
      return found
    },
    [store, sessionId],
  )

  const settle = useCallback(
    (clientIds: ReadonlySet<string>) => store.settle({ sessionId, clientIds }),
    [store, sessionId],
  )

  const outcomes = useMemo(
    () => stagedOutcomesOf({ events, clientIds: staged.map((entry) => entry.clientId) }),
    [events, staged],
  )
  const unread = useMemo(
    () =>
      new Set(
        pending.pending.flatMap((input) =>
          input.message?.clientId === undefined ? [] : [input.message.clientId],
        ),
      ),
    [pending],
  )

  const owned = useMemo(
    () =>
      stagedWithdrawOwnedIdsOf({
        events,
        clientIds: staged.map((entry) => entry.clientId),
        ownedInboxIds: withdrawOwnedInboxIdsOf({ events, intents }),
      }),
    [events, intents, staged],
  )

  useEffect(() => {
    if (staged.length === 0) return

    const settled = staged.flatMap((entry) => {
      const outcome = outcomes.get(entry.clientId)
      if (outcome === undefined) return []
      if (outcome.outcome === EStagedOutcome.Pending) return []
      if (outcome.outcome === EStagedOutcome.Posted && unread.has(entry.clientId)) return []
      return [{ entry, outcome }]
    })
    if (settled.length === 0) return

    const done: string[] = []
    const nowFailed: string[] = []

    for (const { entry, outcome } of settled) {
      if (handled.current.has(entry.clientId)) continue
      handled.current.add(entry.clientId)
      done.push(entry.clientId)

      if (owned.has(entry.clientId)) continue
      if (outcome.outcome === EStagedOutcome.Discarded) {
        restore.current({ text: entry.text, attachments: entry.attachments, reason: undefined })
        continue
      }
      if (outcome.outcome !== EStagedOutcome.Refused) continue
      if (outcome.reason === ALREADY_SENT_REASON) continue

      nowFailed.push(entry.clientId)
      restore.current({
        text: entry.text,
        attachments: entry.attachments,
        reason: outcome.reason,
      })
    }

    if (nowFailed.length > 0) {
      const added = settled.filter(({ entry }) => nowFailed.includes(entry.clientId))
      setRefused((current) => [...current, ...added.map(({ entry }) => entry)])
    }
    if (done.length > 0) settle(new Set(done))
  }, [outcomes, owned, settle, staged, unread])

  const placement = useMemo(
    () => stagedPlacementOf({ staged, events, working }),
    [staged, events, working],
  )

  return {
    staged,
    queue: placement.queue,
    transcript: placement.transcript,
    refused,
    stage,
    settle,
    withdraw,
  }
}
