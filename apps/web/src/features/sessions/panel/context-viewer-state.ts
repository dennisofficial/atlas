'use client'

import type { FileSnapshot } from '@dltech/atlas-client/transcript'
import type { ChangedFile } from '@dltech/atlas-protocol'
import { useCallback, useState } from 'react'

import { recallViewerFile, rememberViewerFile } from './pane-memory'

export enum ESessionFileKind {
  Context = 'context',
  Snapshot = 'snapshot',
  Workspace = 'workspace',
  Changes = 'changes',
}

export type SessionFileTarget =
  | { kind: ESessionFileKind.Snapshot; snapshot: FileSnapshot }
  | { kind: ESessionFileKind.Context; path: string }
  | { kind: ESessionFileKind.Workspace; checkoutId: string; path: string }
  | { kind: ESessionFileKind.Changes; checkoutId: string; file: ChangedFile }

export type SessionFileViewerState = {
  target: SessionFileTarget | undefined
  path: string | undefined
  open: (target: SessionFileTarget) => void
  view: (path: string) => void
  toggle: (path: string) => void
  close: () => void
}

const rememberedTarget = (sessionId: string): SessionFileTarget | undefined => {
  const path = recallViewerFile(sessionId)
  return path === undefined ? undefined : { kind: ESessionFileKind.Context, path }
}

const rememberedPathOf = (target: SessionFileTarget | undefined): string | undefined =>
  target?.kind === ESessionFileKind.Context ? target.path : undefined

export function useSessionFileViewer(sessionId: string): SessionFileViewerState {
  const [target, setTarget] = useState<SessionFileTarget | undefined>(() =>
    rememberedTarget(sessionId),
  )
  const show = useCallback(
    (next: SessionFileTarget | undefined) => {
      rememberViewerFile({ sessionId, path: rememberedPathOf(next) })
      setTarget(next)
    },
    [sessionId],
  )
  const open = useCallback((next: SessionFileTarget) => show(next), [show])
  const view = useCallback((path: string) => show({ kind: ESessionFileKind.Context, path }), [show])
  const toggle = useCallback(
    (path: string) => {
      const contextPath = rememberedPathOf(target)
      show(contextPath === path ? undefined : { kind: ESessionFileKind.Context, path })
    },
    [show, target],
  )
  const close = useCallback(() => show(undefined), [show])
  return { target, path: rememberedPathOf(target), open, view, toggle, close }
}
