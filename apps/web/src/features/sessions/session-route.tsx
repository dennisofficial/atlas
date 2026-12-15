'use client'

import { useRouteParam } from '@/lib/route-param'

import { SessionTransition } from './session-transition'
import { SessionView } from './session-view'

export function SessionRoute() {
  const sessionId = useRouteParam('sessionId')
  return (
    <SessionTransition key={sessionId}>
      <SessionView sessionId={sessionId} />
    </SessionTransition>
  )
}
