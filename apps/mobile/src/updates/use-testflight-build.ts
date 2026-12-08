import * as Application from 'expo-application'
import { useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { isNativeBuildBehind } from './native-build'

const CHECK_INTERVAL_MS = 10 * 60 * 1000

export type TestflightBuild = { latest: string | null; behind: boolean }

const isTestflightInstall = async (): Promise<boolean> => {
  if (Platform.OS !== 'ios' || __DEV__) return false
  return (await Application.getAppleStoreEnvironmentAsync()) === 'sandbox'
}

export const useTestflightBuild = (): TestflightBuild => {
  const { api } = useAuth()
  const [latest, setLatest] = useState<string | null>(null)
  const [foregrounds, setForegrounds] = useState(0)
  const lastCheckedAt = useRef(0)

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setForegrounds((count) => count + 1)
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (api === undefined) return
    const now = Date.now()
    if (foregrounds > 0 && now - lastCheckedAt.current < CHECK_INTERVAL_MS) return
    lastCheckedAt.current = now
    let cancelled = false
    void isTestflightInstall()
      .then((testflight) => (testflight ? api.testflight.latestBuild.query({}) : null))
      .then((reply) => {
        if (cancelled || reply === null) return
        setLatest(reply.buildNumber)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [api, foregrounds])

  return {
    latest,
    behind: isNativeBuildBehind({ installed: Application.nativeBuildVersion, latest }),
  }
}
