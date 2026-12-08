'use client'

import { useEffect, useState } from 'react'

import type { PrStateWire } from '@dltech/atlas-wire/web'

import { subscribeApiPrStates, type ApiPrStatesSubscribe } from './api-pr-states-source'

const NONE: readonly PrStateWire[] = []

export function useApiPrStates({
  subscribe,
  enabled = true,
}: {
  subscribe?: ApiPrStatesSubscribe | undefined
  enabled?: boolean
} = {}): readonly PrStateWire[] {
  const [states, setStates] = useState<readonly PrStateWire[]>(NONE)
  useEffect(() => {
    setStates(NONE)
    if (!enabled) return
    return subscribeApiPrStates({ subscribe, onStates: setStates })
  }, [subscribe, enabled])
  return enabled ? states : NONE
}
