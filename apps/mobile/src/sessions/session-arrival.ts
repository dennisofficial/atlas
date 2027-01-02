import { usePathname } from 'expo-router'
import { useEffect } from 'react'

import { ESessionsListLayout } from '../layout/posture'
import { usePosture } from '../layout/use-posture'
import { applyNavigation } from '../navigation/apply-navigation'
import { subscribeSessionRequests } from '../navigation/open-session'
import { sessionArrivalOf } from '../navigation/root-navigation'
import { selectedSessionStore } from './selected-session'
import { useSessionsDrawer } from './sessions-drawer-state'

export const SessionArrival = (): null => {
  const pathname = usePathname()
  const { sessionsList } = usePosture()
  const { setOpen } = useSessionsDrawer()

  useEffect(
    () =>
      subscribeSessionRequests((id) => {
        if (sessionsList !== ESessionsListLayout.Panel) setOpen(false)
        const selected = selectedSessionStore().current()
        for (const step of sessionArrivalOf({ pathname, id, selected })) applyNavigation(step)
      }),
    [pathname, sessionsList, setOpen],
  )

  return null
}
