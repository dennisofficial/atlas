'use client'

import { Activity, useLayoutEffect, useOptimistic, type ReactNode } from 'react'

import { watchSessionNavigation } from './session-navigation'
import { SessionPending } from './session-recovery-views'

export function SessionTransition({ children }: { children: ReactNode }) {
  const [switching, setSwitching] = useOptimistic(false)
  useLayoutEffect(() => watchSessionNavigation(setSwitching), [setSwitching])

  return (
    <>
      {switching ? <SessionPending /> : null}
      <Activity mode={switching ? 'hidden' : 'visible'}>{children}</Activity>
    </>
  )
}
