'use client'

import { useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'

import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { isSessionWorking } from '@dltech/atlas-client/stream'
import type { SessionViewOutput } from '@dltech/atlas-protocol'
import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'
import { useIsMobile } from '@dltech/atlas-ui/hooks/use-mobile'

import {
  type SessionViewModel,
  shellTailTextOf,
  contextChangesOf,
} from '@dltech/atlas-session-details'
import { useIsDesktop } from '@/features/desktop/use-is-desktop'
import { openBrowserUrl } from './browser/open-browser'
import { type SessionFileTarget, useSessionFileViewer } from './context-viewer-state'
import { ESessionPaneTab } from './pane-tab'
import type { SessionPaneState } from './pane-state'
import type { SessionPaneValue } from './pane-value'
import { previewPortsOf } from './preview-ports'
import { useSessionCloseShortcut } from './use-session-close-shortcut'
import { useSessionSnapshotSearch } from './use-session-snapshot-search'
import { enteredWorktreePathOf } from '../data/entered-worktree'
import { usePreviewWake } from '../data/use-preview-wake'
import { useTurnEndCount } from '@/features/threads/data/use-turn-end-count'
import { useBrowserOpenRequest } from '@/features/threads/panel/preview/desktop/use-browser-open'

export type PaneSnapshot = Pick<
  SessionSnapshot,
  'view' | 'status' | 'shells' | 'foldable' | 'events'
>

const NO_CHECKOUTS: SessionViewOutput['checkouts'] = { repos: [], primary: null }

export type SessionPaneWiring = {
  paneValue: SessionPaneValue
  ports: PreviewPort[]
  shellTails: Readonly<Record<string, string>>
  openBrowser: (url: string) => void
}

export function useSessionPaneWiring(args: {
  sessionId: string
  title: string | undefined
  startedAt: string | undefined
  projectId: string | undefined
  model: SessionViewModel
  snapshot: PaneSnapshot
  mainThreadId: string | undefined
  pane: SessionPaneState
}): SessionPaneWiring {
  const { sessionId, title, startedAt, projectId, model, snapshot, mainThreadId, pane } = args
  const { openTab, openRequest, requestOpen, consumeOpenRequest } = pane
  const { view: viewOutput, status, shells, foldable } = snapshot
  const threadWorktreePath = useMemo(
    () =>
      mainThreadId === undefined
        ? undefined
        : enteredWorktreePathOf({ events: foldable, threadId: mainThreadId }),
    [mainThreadId, foldable],
  )
  const shellTails = useMemo(() => shellTailTextOf(shells), [shells])
  const contextChanged = useMemo(() => contextChangesOf(foldable), [foldable])
  const turnEnds = useTurnEndCount(isSessionWorking(status))
  const ports = useMemo(() => previewPortsOf(model.previews), [model.previews])
  const openBrowserTab = useCallback(() => openTab(ESessionPaneTab.Browser), [openTab])
  useBrowserOpenRequest({ sessionId, openTab: openBrowserTab })
  const handleOpen = useCallback(
    (url: string) => {
      openBrowserUrl({ sessionId, url, ports })
      openBrowserTab()
    },
    [sessionId, ports, openBrowserTab],
  )
  const openBrowser = usePreviewWake({
    sessionId,
    power: status?.pod?.power?.phase,
    ports,
    open: handleOpen,
  })
  const isMobile = useIsMobile()
  const desktop = useIsDesktop()
  const router = useRouter()
  const handleDeselect = useCallback(() => {
    router.push('/threads')
  }, [router])
  useSessionCloseShortcut({
    enabled: desktop,
    sessionId,
    pane,
    isMobile,
    deselect: handleDeselect,
  })
  const setSheetOpen = pane.setSheetOpen
  const viewer = useSessionFileViewer(sessionId)
  const viewerOpen = viewer.open
  const viewerView = viewer.view
  const viewerToggle = viewer.toggle
  const handleFileOpen = useCallback(
    (target: SessionFileTarget) => {
      viewerOpen(target)
      if (isMobile) setSheetOpen(false)
    },
    [viewerOpen, isMobile, setSheetOpen],
  )
  useSessionSnapshotSearch(handleFileOpen)
  const handleFileView = useCallback(
    (path: string) => {
      viewerView(path)
      if (isMobile) setSheetOpen(false)
    },
    [viewerView, isMobile, setSheetOpen],
  )
  const handleFileToggle = useCallback(
    (path: string) => {
      viewerToggle(path)
      if (isMobile) setSheetOpen(false)
    },
    [viewerToggle, isMobile, setSheetOpen],
  )
  const fileViewer = useMemo(
    () => ({ ...viewer, open: handleFileOpen, view: handleFileView, toggle: handleFileToggle }),
    [viewer, handleFileOpen, handleFileView, handleFileToggle],
  )
  const paneValue = useMemo<SessionPaneValue>(
    () => ({
      sessionId,
      title,
      startedAt,
      projectId,
      view: model,
      viewLoaded: viewOutput !== undefined,
      checkouts: viewOutput?.checkouts ?? NO_CHECKOUTS,
      threadWorktreePath,
      status,
      events: snapshot.events,
      contextChanged,
      turnEnds,
      shellTails,
      openTab,
      openRequest,
      requestOpen,
      consumeOpenRequest,
      openBrowser,
      fileViewer,
      podSizeRequest: pane.podSizeRequest,
      requestPodSize: pane.requestPodSize,
      consumePodSizeRequest: pane.consumePodSizeRequest,
    }),
    [
      sessionId,
      title,
      startedAt,
      projectId,
      model,
      viewOutput,
      threadWorktreePath,
      status,
      snapshot.events,
      contextChanged,
      turnEnds,
      shellTails,
      openTab,
      openRequest,
      requestOpen,
      consumeOpenRequest,
      openBrowser,
      fileViewer,
      pane.podSizeRequest,
      pane.requestPodSize,
      pane.consumePodSizeRequest,
    ],
  )
  return { paneValue, ports, shellTails, openBrowser }
}
