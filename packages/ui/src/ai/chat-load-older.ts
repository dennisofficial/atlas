'use client'

import { useCallback, useRef } from 'react'

export const LOAD_OLDER_THRESHOLD_PX = 400

export const LOAD_OLDER_RETRY_MS = 1000

export function useLoadOlder({
  onLoadOlder,
}: {
  onLoadOlder: (() => Promise<number>) | undefined
}) {
  const loading = useRef(false)
  const retryAt = useRef(Number.NEGATIVE_INFINITY)

  return useCallback(
    (offset: number) => {
      if (onLoadOlder === undefined) return
      if (offset > LOAD_OLDER_THRESHOLD_PX) return
      if (loading.current || Date.now() < retryAt.current) return
      loading.current = true
      const holdRetries = () => {
        retryAt.current = Date.now() + LOAD_OLDER_RETRY_MS
      }
      void onLoadOlder()
        .then((loaded) => {
          if (loaded === 0) holdRetries()
        })
        .catch(holdRetries)
        .finally(() => {
          loading.current = false
        })
    },
    [onLoadOlder],
  )
}
