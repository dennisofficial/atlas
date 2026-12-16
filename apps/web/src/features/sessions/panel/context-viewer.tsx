'use client'

import { type KeyboardEvent, useEffect, useRef } from 'react'

import { cn } from '@dltech/atlas-ui/lib/utils'

import { EDesktopShortcut } from '@/features/desktop/desktop-shortcut'
import {
  EShortcutTargetKind,
  registerShortcutTarget,
} from '@/features/desktop/desktop-shortcut-targets'

import { ChangedFileView } from '../changes/changed-file-view'
import { ContextFileView, EFileDismiss } from '../files/context-file-view'
import { SnapshotFileView } from '../files/snapshot-file-view'
import { WorkspaceFileView } from '../files/workspace-file-view'
import { ESessionFileKind, type SessionFileTarget } from './context-viewer-state'
import { ENTER_MOTION, EXIT_MOTION, useLeavingTarget, useViewerFocus } from './file-viewer-overlay'

const labelOf = (target: SessionFileTarget): string => {
  if (target.kind === ESessionFileKind.Snapshot) return `Saved file ${target.snapshot.name}`
  if (target.kind === ESessionFileKind.Context) return `Context file ${target.path}`
  if (target.kind === ESessionFileKind.Workspace) return `Workspace file ${target.path}`
  return `Changed file ${target.file.path}`
}

const keyOf = (target: SessionFileTarget): string => {
  if (target.kind === ESessionFileKind.Snapshot) return `snapshot:${target.snapshot.uploadId}`
  if (target.kind === ESessionFileKind.Context) return `context:${target.path}`
  if (target.kind === ESessionFileKind.Workspace)
    return `workspace:${target.checkoutId}:${target.path}`
  return `changes:${target.checkoutId}:${target.file.path}`
}

function FileBody(props: { sessionId: string; target: SessionFileTarget; onClose: () => void }) {
  const { target } = props
  if (target.kind === ESessionFileKind.Snapshot) {
    return (
      <SnapshotFileView
        sessionId={props.sessionId}
        snapshot={target.snapshot}
        onClose={props.onClose}
      />
    )
  }
  if (target.kind === ESessionFileKind.Context) {
    return (
      <ContextFileView
        sessionId={props.sessionId}
        path={target.path}
        onBack={props.onClose}
        dismiss={EFileDismiss.Close}
      />
    )
  }
  if (target.kind === ESessionFileKind.Workspace) {
    return (
      <WorkspaceFileView
        sessionId={props.sessionId}
        checkoutId={target.checkoutId}
        path={target.path}
        onClose={props.onClose}
      />
    )
  }
  return (
    <ChangedFileView
      sessionId={props.sessionId}
      checkoutId={target.checkoutId}
      file={target.file}
      onClose={props.onClose}
    />
  )
}

export function SessionFileViewer(props: {
  sessionId: string
  target: SessionFileTarget | undefined
  reserveDetails: boolean
  onClose: () => void
}) {
  const dialog = useRef<HTMLDivElement | null>(null)
  const { shown, leaving, handleLeft } = useLeavingTarget(props.target)
  useViewerFocus({ target: props.target, dialog })
  const target = props.target
  const { onClose } = props
  useEffect(() => {
    if (target === undefined) return
    return registerShortcutTarget({
      kind: EShortcutTargetKind.File,
      element: () => (leaving ? null : dialog.current),
      paneId: () => undefined,
      run: (shortcut) => {
        if (shortcut.action !== EDesktopShortcut.CloseTab) return false
        onClose()
        return true
      },
    })
  }, [target, leaving, onClose])
  if (shown === undefined) return null

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    props.onClose()
  }

  return (
    <div
      ref={dialog}
      data-session-file-viewer
      data-session-file-kind={shown.kind}
      data-leaving={leaving ? '' : undefined}
      role="dialog"
      aria-modal={false}
      aria-label={labelOf(shown)}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onAnimationEnd={handleLeft}
      className={cn(
        'absolute top-17 bottom-3 left-3 right-3 z-10 flex min-h-0 flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-border outline-none',
        props.reserveDetails && '@min-[64rem]:right-[21.5rem]',
        leaving ? cn(EXIT_MOTION, 'pointer-events-none') : ENTER_MOTION,
      )}
    >
      <div
        key={keyOf(shown)}
        className="flex min-h-0 flex-1 flex-col animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none"
      >
        <FileBody sessionId={props.sessionId} target={shown} onClose={props.onClose} />
      </div>
    </div>
  )
}
