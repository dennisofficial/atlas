import * as Application from 'expo-application'
import { useCallback, useEffect, useRef, useState } from 'react'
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
  const lastCheckedAt = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const check = useCallback(
    ({ force }: { force: boolean }) => {
      if (api === undefined) return
      const now = Date.now()
      if (!force && now - lastCheckedAt.current < CHECK_INTERVAL_MS) return
      lastCheckedAt.current = now
      void isTestflightInstall()
        .then((testflight) => (testflight ? api.testflight.latestBuild.query({}) : null))
        .then((reply) => {
          if (!mounted.current || reply === null) return
          setLatest(reply.buildNumber)
        })
        .catch(() => undefined)
    },
    [api],
  )

  useEffect(() => {
    check({ force: true })
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check({ force: false })
    })
    return () => subscription.remove()
  }, [check])

  return {
    latest,
    behind: isNativeBuildBehind({ installed: Application.nativeBuildVersion, latest }),
  }
}
