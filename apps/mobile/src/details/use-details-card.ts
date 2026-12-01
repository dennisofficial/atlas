import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useState } from 'react'

import { usePosture } from '../layout/use-posture'
import { drawerCoversSessionOf } from '../sessions/drawer-layout'
import { useSessionsDrawer } from '../sessions/sessions-drawer-state'
import {
  closedDetailsCardOf,
  reconciledDetailsCardOf,
  type TDetailsCardState,
} from './details-card-state'
import { keepsDetailsOpenOnBlur } from './details-destination'

export type TDetailsCardControl = { open: boolean; toggle: () => void; close: () => void }

export const useDetailsCard = (sessionId: string): TDetailsCardControl => {
  const { open: drawerOpen } = useSessionsDrawer()
  const posture = usePosture()
  const drawerCoversSession = drawerCoversSessionOf({
    listLayout: posture.sessionsList,
    drawerOpen,
  })
  const [held, setHeld] = useState<TDetailsCardState>(() => closedDetailsCardOf(sessionId))
  const state = reconciledDetailsCardOf({ state: held, sessionId, drawerCoversSession })
  if (state !== held) setHeld(state)
  const toggle = useCallback(
    () => setHeld({ open: !state.open, sessionId }),
    [state.open, sessionId],
  )
  const close = useCallback(() => setHeld(closedDetailsCardOf(sessionId)), [sessionId])
  const navigation = useNavigation()
  useFocusEffect(
    useCallback(
      () => () => {
        if (keepsDetailsOpenOnBlur(navigation.getState()?.routes.at(-1)?.name)) return
        close()
      },
      [close, navigation],
    ),
  )
  return { open: state.open, toggle, close }
}
