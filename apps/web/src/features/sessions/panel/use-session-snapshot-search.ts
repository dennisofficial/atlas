'use client'

import { snapshotFromSearch } from '@dltech/atlas-client/transcript'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { ESessionFileKind, type SessionFileTarget } from './context-viewer-state'

export function useSessionSnapshotSearch(open: (target: SessionFileTarget) => void) {
  const router = useRouter()
  const pathname = usePathname()
  const searchKey = useSearchParams()?.toString() ?? ''
  const consumed = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (consumed.current === searchKey) return
    consumed.current = searchKey
    const params = new URLSearchParams(searchKey)
    const snapshot = snapshotFromSearch(params)
    if (!snapshot) return
    open({ kind: ESessionFileKind.Snapshot, snapshot })
    for (const key of ['snapshot', 'name', 'source']) params.delete(key)
    const rest = params.toString()
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false })
  }, [router, pathname, searchKey, open])
}
