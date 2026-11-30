'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FolderTreeIcon } from 'lucide-react'

import { EFilesRoot } from '@dltech/atlas-protocol'
import { api, cloudCall } from '@/lib/api-client'
import { fileSource, type FileSource } from '@/features/threads/data/file-source'
import { usePodReadySource } from '@/features/threads/data/use-pod-ready-source'
import { useCheckoutChoice } from '../checkouts/checkout-choice-context'
import { usePodHold } from '../data/use-pod-hold'
import { usePodWake } from '../data/use-pod-wake'
import { podReady, podAttached } from '../data/pod-attachment'
import { EPaneOpen, checkoutPathOf, contextPathOf } from '../panel/pane-open'
import { useSessionPaneValue } from '../panel/pane-value'
import { PodDisconnected } from '../panel/pod-disconnected'
import { PodNotReady } from '../panel/pod-not-ready'
import { useReadyDeadline } from '../data/use-ready-deadline'
import { ContextFileView } from './context-file-view'
import { FilesBody, Loading, Notice } from './files-body'
import { useContextFile } from './use-context-file'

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
  const { sessionId, status, openRequest, consumeOpenRequest } = useSessionPaneValue()
  const { changes, options, selectedId, select } = useCheckoutChoice()
  const [openPath, setOpenPath] = useState<string | undefined>(undefined)
  const { contextPath, setContextPath } = useContextFile(sessionId)
  const handledOpen = useRef(0)
  const sourceOf = props.sourceOf ?? fileSource
  const source = useMemo(
    () => (selectedId === undefined ? null : sourceOf({ sessionId, checkoutId: selectedId })),
    [sourceOf, sessionId, selectedId],
  )
  const attached = podAttached(status)
  const ready = podReady(status)
  const { source: readySource, waking } = usePodReadySource({ source })
  const requestedContextPath =
    openRequest === undefined
      ? undefined
      : (contextPathOf({ path: openRequest.path, sessionId }) ??
        (openRequest.kind === EPaneOpen.Context ? openRequest.path : undefined))
  const shownContextPath = contextPath ?? requestedContextPath
  const showingContext = shownContextPath !== undefined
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
  const { stalled: readyStalled, restart: restartReady } = useReadyDeadline({
    waiting: attached && !ready,
    deadlineMs: props.readyDeadlineMs,
  })
  const handleRetryReady = useCallback(() => {
    restartReady()
    wakePod()
  }, [restartReady, wakePod])
  useEffect(() => {
    if (openRequest === undefined) return
    if (openRequest.kind === EPaneOpen.Changes) return
    if (handledOpen.current === openRequest.id) return
    const context = contextPathOf({ path: openRequest.path, sessionId })
    if (context !== undefined || openRequest.kind === EPaneOpen.Context) {
      handledOpen.current = openRequest.id
      consumeOpenRequest(openRequest.id)
      setContextPath(context ?? openRequest.path)
      return
    }
    if (changes.status !== 'ready') return
    const target = checkoutPathOf({ path: openRequest.path, options, selectedId })
    handledOpen.current = openRequest.id
    consumeOpenRequest(openRequest.id)
    if (target === undefined) return
    setContextPath(undefined)
    select(target.checkoutId)
    setOpenPath(target.path)
  }, [
    openRequest,
    changes.status,
    options,
    selectedId,
    select,
    consumeOpenRequest,
    sessionId,
    setContextPath,
  ])
  const handleOpened = useCallback(() => setOpenPath(undefined), [])
  const handleBack = useCallback(() => setContextPath(undefined), [setContextPath])

  if (shownContextPath !== undefined) {
    return <ContextFileView sessionId={sessionId} path={shownContextPath} onBack={handleBack} />
  }
  if (!attached)
    return <PodDisconnected tab="Files" state={state} message={wakeMessage} onWake={wakePod} />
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
  return (
    <FilesBody
      key={selectedId}
      sessionId={sessionId}
      source={readySource}
      podAwake={ready}
      waking={waking}
      openPath={openPath}
      onOpened={handleOpened}
    />
  )
}

export const FILES_TAB_ICON = <FolderTreeIcon />
