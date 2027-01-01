import type { ApiClient } from '@dltech/atlas-api-router'
import * as Linking from 'expo-linking'
import { useEffect, useRef, useState } from 'react'

import { EAuthState } from '../auth/auth-reducer'
import { destinationOfUrl, type TDestination } from '../navigation/destination'
import { openSessionWhenReady } from '../navigation/open-session'
import { lastNotificationTap, subscribeToNotificationResponses } from './notification-handler'
import { reportNotificationResponse } from './notification-track'
import { claimSessionTap, type TNotificationTap } from './session-tap'

export const useIncomingSessions = ({
  state,
  api,
}: {
  state: EAuthState
  api: ApiClient | undefined
}): void => {
  const [incoming, setIncoming] = useState<TDestination | undefined>(undefined)
  const [launchUrl] = useState(() => Linking.getInitialURL())
  const launchRead = useRef(false)
  const replaying = useRef<TDestination | undefined>(undefined)
  const signedIn = state === EAuthState.SignedIn

  useEffect(() => {
    const handled = new Set<string>()
    const route = (tap: TNotificationTap) => {
      void reportNotificationResponse({
        client: api,
        actionIdentifier: tap.actionIdentifier ?? '',
        data: tap.data,
      })
      const sessionId = claimSessionTap({ handled, tap })
      if (sessionId === undefined) return
      setIncoming((current) => current ?? { pathname: '/sessions/[id]', params: { id: sessionId } })
    }
    const subscription = subscribeToNotificationResponses({ onTap: route })
    const launch = lastNotificationTap()
    if (launch !== undefined) route(launch)
    return () => subscription.remove()
  }, [api])

  useEffect(() => {
    if (state !== EAuthState.SignedOut || launchRead.current) return
    launchRead.current = true
    void launchUrl.then((url) => {
      const destination = destinationOfUrl(url)
      if (destination !== undefined) setIncoming((current) => current ?? destination)
    })
  }, [state, launchUrl])

  useEffect(() => {
    if (!signedIn || incoming === undefined || replaying.current === incoming) return
    replaying.current = incoming
    setIncoming(undefined)
    const id = incoming.params.id
    setTimeout(() => openSessionWhenReady(id), 0)
  }, [incoming, signedIn])
}
