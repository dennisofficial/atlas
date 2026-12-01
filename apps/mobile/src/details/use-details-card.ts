import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { useSessionsDrawer } from '../sessions/sessions-drawer-state'
import {
  closedDetailsCardOf,
  reconciledDetailsCardOf,
  type TDetailsCardState,
} from './details-card-state'

export type TDetailsCardControl = { open: boolean; toggle: () => void; close: () => void }

export const useDetailsCard = (sessionId: string): TDetailsCardControl => {
  const { open: drawerOpen } = useSessionsDrawer()
  const [held, setHeld] = useState<TDetailsCardState>(() => closedDetailsCardOf(sessionId))
  const state = reconciledDetailsCardOf({ state: held, sessionId, drawerOpen })
  if (state !== held) setHeld(state)
  const toggle = useCallback(
    () => setHeld({ open: !state.open, sessionId }),
    [state.open, sessionId],
  )
  const close = useCallback(() => setHeld(closedDetailsCardOf(sessionId)), [sessionId])
  useFocusEffect(useCallback(() => close, [close]))
  return { open: state.open, toggle, close }
}
