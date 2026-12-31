'use client'

import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'

const DOWNLOAD_FAILED = 'Could not download the file'

export type Download = { downloading: boolean; start: () => void }

export function useDownload(run: () => Promise<void>): Download {
  const [downloading, setDownloading] = useState(false)
  const busy = useRef(false)
  const latest = useRef(run)
  latest.current = run
  const start = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setDownloading(true)
    latest
      .current()
      .catch((failure: unknown) =>
        toast.error(DOWNLOAD_FAILED, {
          description: failure instanceof Error ? failure.message : undefined,
        }),
      )
      .finally(() => {
        busy.current = false
        setDownloading(false)
      })
  }, [])
  return { downloading, start }
}
