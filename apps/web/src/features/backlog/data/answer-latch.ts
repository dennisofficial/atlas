import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'

import type { BacklogItemSummary } from '@dltech/atlas-protocol'

export enum EAnswerState {
  Open = 'open',
  Sending = 'sending',
  Accepted = 'accepted',
}

export const ANSWER_LABEL: Record<EAnswerState, string> = {
  [EAnswerState.Open]: 'Answer',
  [EAnswerState.Sending]: 'Sending…',
  [EAnswerState.Accepted]: 'Answered',
}

type AnswerLatches = {
  states: Map<string, EAnswerState>
  listeners: Set<() => void>
}

const latchesByClient = new WeakMap<QueryClient, AnswerLatches>()

const latchesOf = (client: QueryClient): AnswerLatches => {
  const held = latchesByClient.get(client)
  if (held !== undefined) return held
  const latches: AnswerLatches = { states: new Map(), listeners: new Set() }
  latchesByClient.set(client, latches)
  return latches
}

const questionKeyOf = ({ projectId, number, decision }: BacklogItemSummary): string =>
  `${projectId}:${number}:${decision?.askedAt ?? ''}`

export function useAnswerLatch(item: BacklogItemSummary) {
  const latches = latchesOf(useQueryClient())
  const key = questionKeyOf(item)
  const subscribe = useCallback(
    (listener: () => void) => {
      latches.listeners.add(listener)
      return () => void latches.listeners.delete(listener)
    },
    [latches],
  )
  const read = () => latches.states.get(key) ?? EAnswerState.Open
  const state = useSyncExternalStore(subscribe, read, read)
  const set = (next: EAnswerState) => {
    latches.states.set(key, next)
    for (const listener of latches.listeners) listener()
  }
  const claim = (): boolean => {
    if (read() !== EAnswerState.Open) return false
    set(EAnswerState.Sending)
    return true
  }
  return {
    state,
    claim,
    accept: () => set(EAnswerState.Accepted),
    release: () => set(EAnswerState.Open),
  }
}
