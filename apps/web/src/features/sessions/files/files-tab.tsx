'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { FolderTreeIcon } from 'lucide-react'

import { EFilesRoot, type ChangedFile } from '@dltech/atlas-protocol'
import { api, cloudCall } from '@/lib/api-client'
import { fileSource, type FileSource } from '@/features/threads/data/file-source'
import { usePodReadySource } from '@/features/threads/data/use-pod-ready-source'
import { useCheckoutChoice } from '../checkouts/checkout-choice-context'
import { usePodHold } from '../data/use-pod-hold'
import { usePodWake } from '../data/use-pod-wake'
import { podReady, podAttached } from '../data/pod-attachment'
import { ESessionFileKind } from '../panel/context-viewer-state'
import { EPaneOpen, checkoutPathOf, contextPathOf } from '../panel/pane-open'
import { useSessionPaneValue } from '../panel/pane-value'
import { PodDisconnected } from '../panel/pod-disconnected'
import { usePodWakingLine } from '../panel/use-pod-waking-line'
import { PodNotReady } from '../panel/pod-not-ready'
import { useReadyDeadline } from '../data/use-ready-deadline'
import { FilesBody, Loading, Notice } from './files-body'

const NO_CHANGED_FILES: readonly ChangedFile[] = []

const requestWake = (sessionId: string) => cloudCall(api.sessions.wake.mutate({ sessionId }))

export function FilesTab(
  props: {
    sourceOf?: (args: {
      sessionId: string
      checkoutId?: string | undefined
      root?: EFilesRoot | undefined
    }) => FileSource
    readyDeadlineMs?: number
  } = {},
) {
  const { sessionId, status, openRequest, consumeOpenRequest, fileViewer } = useSessionPaneValue()
  const { changes, options, selectedId, select } = useCheckoutChoice()
  const handledOpen = useRef(0)
  const sourceOf = props.sourceOf ?? fileSource
  const source = useMemo(
    () => (selectedId === undefined ? null : sourceOf({ sessionId, checkoutId: selectedId })),
    [sourceOf, sessionId, selectedId],
  )
  const attached = podAttached(status)
  const ready = podReady(status)
  const { source: readySource, waking } = usePodReadySource({ source })
  const showingContext =
    fileViewer.target?.kind === ESessionFileKind.Context ||
    (openRequest !== undefined &&
      (openRequest.kind === EPaneOpen.Context ||
        contextPathOf({ path: openRequest.path, sessionId }) !== undefined))
  usePodHold({ sessionId, active: attached && !showingContext })
  const {
    state,
    message: wakeMessage,
    wakePod,
  } = usePodWake({
    sessionId,
    live: ready,
    wake: () => requestWake(sessionId).then(() => undefined),
  })
  const wakingLine = usePodWakingLine()
  const { stalled: readyStalled, restart: restartReady } = useReadyDeadline({
    waiting: attached && !ready,
    deadlineMs: props.readyDeadlineMs,
  })
  const handleRetryReady = useCallback(() => {
    restartReady()
    wakePod()
  }, [restartReady, wakePod])
  const viewerView = fileViewer.view
  const viewerOpen = fileViewer.open
  useEffect(() => {
    if (openRequest === undefined) return
    if (openRequest.kind === EPaneOpen.Changes) return
    if (handledOpen.current === openRequest.id) return
    const context = contextPathOf({ path: openRequest.path, sessionId })
    if (context !== undefined || openRequest.kind === EPaneOpen.Context) {
      handledOpen.current = openRequest.id
      consumeOpenRequest(openRequest.id)
      viewerView(context ?? openRequest.path)
      return
    }
    if (changes.status !== 'ready') return
    const target = checkoutPathOf({ path: openRequest.path, options, selectedId })
    handledOpen.current = openRequest.id
    consumeOpenRequest(openRequest.id)
    if (target === undefined) return
    select(target.checkoutId)
    viewerOpen({
      kind: ESessionFileKind.Workspace,
      checkoutId: target.checkoutId,
      path: target.path,
    })
  }, [
    openRequest,
    changes.status,
    options,
    selectedId,
    select,
    consumeOpenRequest,
    sessionId,
    viewerOpen,
    viewerView,
  ])
  const selectedPath =
    fileViewer.target?.kind === ESessionFileKind.Workspace &&
    fileViewer.target.checkoutId === selectedId
      ? fileViewer.target.path
      : undefined
  const handleSelectFile = (path: string) => {
    if (selectedId === undefined) return
    if (selectedPath === path) {
      fileViewer.close()
      return
    }
    viewerOpen({ kind: ESessionFileKind.Workspace, checkoutId: selectedId, path })
  }

  if (!attached)
    return (
      <PodDisconnected
        tab="Files"
        state={state}
        message={wakeMessage}
        wakingLine={wakingLine}
        onWake={wakePod}
      />
    )
  if (!ready && readyStalled) return <PodNotReady tab="Files" onRetry={handleRetryReady} />
  if (!ready) return <Loading waking />
  if (changes.status === 'loading') return <Loading waking={false} />
  if (changes.status === 'failed') {
    return (
      <div data-files-tab={changes.unavailable ? 'unavailable' : 'failed'}>
        <Notice
          title={changes.unavailable ? 'Change storage unavailable' : 'Files unavailable'}
          description={changes.message}
        />
      </div>
    )
  }
  if (readySource === null || selectedId === undefined) {
    return (
      <div data-files-tab="empty">
        <Notice
          title="No checkout yet"
          description="Files appear once the workspace repository is ready."
        />
      </div>
    )
  }
  const changedFiles =
    changes.checkouts.find((checkout) => checkout.checkoutId === selectedId)?.files ??
    NO_CHANGED_FILES
  return (
    <FilesBody
      key={selectedId}
      sessionId={sessionId}
      source={readySource}
      changedFiles={changedFiles}
      podAwake={ready}
      waking={waking}
      selectedPath={selectedPath}
      onSelectFile={handleSelectFile}
    />
  )
}

export const FILES_TAB_ICON = <FolderTreeIcon />
