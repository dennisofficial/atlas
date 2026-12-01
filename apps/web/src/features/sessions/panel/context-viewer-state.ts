'use client'

import { useCallback, useState } from 'react'

import { recallViewerFile, rememberViewerFile } from './pane-memory'

export type ContextViewerState = {
  path: string | undefined
  view: (path: string) => void
  toggle: (path: string) => void
  close: () => void
}

export function useContextViewer(sessionId: string): ContextViewerState {
  const [path, setPath] = useState(() => recallViewerFile(sessionId))
  const show = useCallback(
    (next: string | undefined) => {
      rememberViewerFile({ sessionId, path: next })
      setPath(next)
    },
    [sessionId],
  )
  const view = useCallback((next: string) => show(next), [show])
  const toggle = useCallback((next: string) => show(next === path ? undefined : next), [show, path])
  const close = useCallback(() => show(undefined), [show])
  return { path, view, toggle, close }
}
