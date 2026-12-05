import { useEffect, useMemo, useState } from 'react'
import { AppState } from 'react-native'

import { useAuth } from '../../../auth/auth-provider'
import { deviceSyncKv } from '../../../storage/device-sync-kv'
import { WARM_DATABASE } from '../../../storage/warm-cache'
import {
  dictationAvailabilityCacheOf,
  initialDictationAvailabilityOf,
} from './dictation-availability-cache'

export const useDictationAvailability = (): boolean => {
  const { api, user } = useAuth()
  const warm = useMemo(
    () =>
      dictationAvailabilityCacheOf({
        kv: deviceSyncKv({ database: WARM_DATABASE }),
        userId: user?.id,
      }),
    [user?.id],
  )
  const [available, setAvailable] = useState(() => initialDictationAvailabilityOf(warm))
  const [foregrounds, setForegrounds] = useState(0)

  useEffect(() => {
    setAvailable(initialDictationAvailabilityOf(warm))
  }, [warm])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setForegrounds((count) => count + 1)
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (api === undefined) return
    let cancelled = false
    void api.dictation.availability
      .query({})
      .then((reply) => {
        if (cancelled) return
        warm?.write(reply)
        setAvailable(reply.available)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [api, warm, foregrounds])

  return available
}
