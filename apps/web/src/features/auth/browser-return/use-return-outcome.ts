'use client'

import { returnOutcomeOf, type ReturnOutcome } from '@dltech/atlas-core'
import { browserReturns, cardOutcomeOf, subscribeCard } from '@dltech/atlas-client/browser-return'
import { useCallback, useSyncExternalStore } from 'react'

const NO_OUTCOME = (): undefined => undefined

export const useReturnOutcome = (args: {
  state: string | undefined
  durable: ReturnOutcome | undefined
}): ReturnOutcome | undefined => {
  const snapshotOf = useCallback(
    () => returnOutcomeOf({ durable: args.durable, local: browserReturns.read(args.state) }),
    [args.state, args.durable],
  )
  return useSyncExternalStore(browserReturns.subscribe, snapshotOf, NO_OUTCOME)
}

export const useCardOutcome = (args: {
  key: string
  durable: ReturnOutcome | undefined
}): ReturnOutcome | undefined => {
  const snapshotOf = useCallback(
    () => cardOutcomeOf({ key: args.key, durable: args.durable }),
    [args.key, args.durable],
  )
  return useSyncExternalStore(subscribeCard, snapshotOf, NO_OUTCOME)
}
