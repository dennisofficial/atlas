'use client'

import { createContext, useContext } from 'react'

import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import type { SessionStatusOutput, SessionViewOutput } from '@dltech/atlas-protocol'

import type { SessionViewModel, ContextChange } from '@dltech/atlas-session-details'
import type { SessionFileViewerState } from './context-viewer-state'
import type { EPaneOpen, PaneOpenRequest } from './pane-open'
import type { ESessionPaneTab } from './pane-tab'

export type SessionPaneValue = {
  readOnly?: boolean
  sessionId: string
  title: string | undefined
  startedAt: string | undefined
  projectId: string | undefined
  view: SessionViewModel
  viewLoaded: boolean
  checkouts: SessionViewOutput['checkouts']
  threadWorktreePath: string | undefined
  status: SessionStatusOutput | undefined
  events: SessionSnapshot['events']
  contextChanged: ContextChange | undefined
  turnEnds: number
  shellTails: Readonly<Record<string, string>>
  podSizeRequest: number
  requestPodSize: () => void
  consumePodSizeRequest: () => void
  openTab: (tab: ESessionPaneTab) => void
  openRequest: PaneOpenRequest | undefined
  requestOpen: (request: { kind: EPaneOpen; path: string }) => void
  consumeOpenRequest: (id: number) => void
  openBrowser: (url: string) => void
  fileViewer: SessionFileViewerState
}

const SessionPaneContext = createContext<SessionPaneValue | null>(null)

export const SessionPaneProvider = SessionPaneContext.Provider

export function useSessionPaneOptional(): SessionPaneValue | null {
  return useContext(SessionPaneContext)
}

export function useSessionPaneValue(): SessionPaneValue {
  const value = useSessionPaneOptional()
  if (value === null) throw new Error('useSessionPaneValue needs a SessionPaneProvider')
  return value
}
