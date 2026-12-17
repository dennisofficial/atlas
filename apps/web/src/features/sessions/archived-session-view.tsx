'use client'

import { type ReactNode, useCallback, useMemo, useState } from 'react'

import { promptMarkOf } from '@dltech/atlas-core'
import type { SessionSummary } from '@dltech/atlas-protocol'
import { railPromptMarksOf, type RailPromptMark } from '@dltech/atlas-client/stream'
import { podStartFactsOf } from '@dltech/atlas-client/transcript'
import { sessionViewModelOf } from '@dltech/atlas-session-details'
import { Sheet, SheetContent, SheetTitle } from '@dltech/atlas-ui/components/sheet'

import { SessionDiagramRepairProvider } from '@/features/threads/data/session-diagram-repair-provider'
import {
  ThreadPanelProvider,
  type ThreadPanelValue,
} from '@/features/threads/panel/thread-panel-context'
import { McpIconsProvider } from '@/features/threads/transcript/mcp-icons'
import { ThreadTranscript } from '@/features/threads/thread-transcript'

import { SessionAgentPanel } from './agents/session-agent-panel'
import { ArchivedBanner, ARCHIVED_BANNER_TOP_INSET } from './archived-banner'
import { useDiagramRepairedTranscript } from './data/use-session-diagram-transcript'
import { useSessionReveal } from './data/use-session-reveal'
import { useSessionStream } from './data/use-session-stream'
import { useSessionTranscript } from './data/use-session-transcript'
import { sessionLog, sessionStream } from './data/session-stream'
import { ESessionFileKind, type SessionFileTarget } from './panel/context-viewer-state'
import { SessionFileViewer } from './panel/context-viewer'
import { SessionPaneProvider, type SessionPaneValue } from './panel/pane-value'
import { useSessionSnapshotSearch } from './panel/use-session-snapshot-search'

const noop = () => undefined

const NO_CHECKOUTS: SessionPaneValue['checkouts'] = { repos: [], primary: null }

type AgentTarget = { id: string; parent: string | undefined }

function ArchivedHeader({ title }: { title: string | undefined }) {
  return (
    <header
      data-session-read-only
      className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4"
    >
      <p className="min-w-0 flex-1 truncate text-sm font-medium">{title ?? 'Session'}</p>
      <span className="shrink-0 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground">
        Read only
      </span>
    </header>
  )
}

export function ArchivedShell({
  sessionId,
  title,
  sandboxRemoved,
  onRestored,
  children,
}: {
  sessionId: string
  title: string | undefined
  sandboxRemoved: boolean
  onRestored: () => void
  children: ReactNode
}) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <ArchivedHeader title={title} />
      <ArchivedBanner
        sessionId={sessionId}
        archived
        sandboxRemoved={sandboxRemoved}
        onRestored={onRestored}
      />
      <div className="@container relative min-h-0 flex-1">
        <div className="isolate h-full">{children}</div>
      </div>
    </div>
  )
}

export function ArchivedSessionView({
  sessionId,
  summary,
  sandboxRemoved,
  sessions,
  onRestored,
}: {
  sessionId: string
  summary: SessionSummary | undefined
  sandboxRemoved: boolean
  sessions: readonly SessionSummary[]
  onRestored: () => void
}) {
  const { snapshot, loadOlder, loadThrough } = useSessionStream({
    sessionId,
    connection: sessionStream,
    log: sessionLog(),
  })
  const reveal = useSessionReveal(snapshot)
  const sessionNameOf = useMemo(() => {
    const titles = new Map(
      sessions.map((session) => [session.sessionId, session.title ?? undefined]),
    )
    return (id: string) => titles.get(id)
  }, [sessions])
  const view = useSessionTranscript({ snapshot, reveal, sessionNameOf })
  const { items } = useDiagramRepairedTranscript({
    sessionId,
    items: view.items,
  })
  const railMarks = useMemo(() => {
    const prompts =
      snapshot.prompts.length > 0
        ? snapshot.prompts
        : snapshot.events.flatMap((event) => promptMarkOf(event) ?? [])
    return railPromptMarksOf({ prompts, events: snapshot.events })
  }, [snapshot.prompts, snapshot.events])
  const handleRevealMark = useCallback(
    async (mark: RailPromptMark) => {
      await loadThrough(mark.seq)
    },
    [loadThrough],
  )
  const podStart = useMemo(() => podStartFactsOf(snapshot.status), [snapshot.status])
  const model = useMemo(() => sessionViewModelOf(snapshot.view), [snapshot.view])

  const [fileTarget, setFileTarget] = useState<SessionFileTarget>()
  const handleFileOpen = useCallback((target: SessionFileTarget) => {
    if (target.kind !== ESessionFileKind.Snapshot) return
    setFileTarget(target)
  }, [])
  useSessionSnapshotSearch(handleFileOpen)
  const handleFileClose = useCallback(() => setFileTarget(undefined), [])

  const [agent, setAgent] = useState<AgentTarget | undefined>(undefined)
  const handleOpenAgent = useCallback((id: string, parent?: string) => {
    setAgent({ id, parent })
  }, [])
  const handleCloseAgent = useCallback(() => setAgent(undefined), [])

  const panel = useMemo<ThreadPanelValue>(
    () => ({
      threadId: sessionId,
      loaded: true,
      error: null,
      working: false,
      changesPath: undefined,
      agentId: agent?.id,
      agentParentId: agent?.parent,
      contextPath: undefined,
      filePath: undefined,
      openChanges: noop,
      openAgent: handleOpenAgent,
      openDetails: noop,
      clearAgent: handleCloseAgent,
      openContextFile: noop,
      toggleContextFile: noop,
      closeContextFile: noop,
      openFile: noop,
      closeFile: noop,
      closePanel: noop,
    }),
    [sessionId, agent, handleOpenAgent, handleCloseAgent],
  )
  const paneValue = useMemo<SessionPaneValue>(
    () => ({
      sessionId,
      readOnly: true,
      title: summary?.title ?? undefined,
      startedAt: summary?.createdAt,
      projectId: summary?.projectId ?? undefined,
      view: model,
      viewLoaded: snapshot.view !== undefined,
      checkouts: NO_CHECKOUTS,
      threadWorktreePath: undefined,
      status: snapshot.status,
      events: snapshot.events,
      contextChanged: undefined,
      turnEnds: 0,
      shellTails: {},
      openTab: noop,
      openRequest: undefined,
      requestOpen: noop,
      consumeOpenRequest: noop,
      openBrowser: noop,
      podSizeRequest: 0,
      requestPodSize: noop,
      consumePodSizeRequest: noop,
      fileViewer: {
        target: fileTarget,
        path: undefined,
        open: handleFileOpen,
        view: noop,
        toggle: noop,
        close: handleFileClose,
      },
    }),
    [
      sessionId,
      summary,
      model,
      snapshot.view,
      snapshot.status,
      snapshot.events,
      fileTarget,
      handleFileOpen,
      handleFileClose,
    ],
  )

  return (
    <SessionPaneProvider value={paneValue}>
      <ThreadPanelProvider value={panel}>
        <McpIconsProvider icons={model.mcpIcons}>
          <ArchivedShell
            sessionId={sessionId}
            title={summary?.title ?? undefined}
            sandboxRemoved={sandboxRemoved}
            onRestored={onRestored}
          >
            <SessionDiagramRepairProvider repairDiagram={null}>
              <SessionFileViewer
                sessionId={sessionId}
                target={fileTarget}
                reserveDetails={false}
                onClose={handleFileClose}
              />
              <ThreadTranscript
                sessionId={sessionId}
                items={items}
                answers={view.answers}
                spawns={view.spawns}
                marks={railMarks}
                onRevealMark={handleRevealMark}
                failureCard={null}
                failedLabel={null}
                podStart={podStart}
                working={false}
                onRetryBoot={noop}
                rewind={null}
                summarise={null}
                resume={null}
                boot={null}
                onLoadOlder={loadOlder}
                topInset={ARCHIVED_BANNER_TOP_INSET}
              />
            </SessionDiagramRepairProvider>
          </ArchivedShell>
          <Sheet open={agent !== undefined} onOpenChange={(open) => !open && handleCloseAgent()}>
            <SheetContent side="right">
              <SheetTitle className="sr-only">Sub-agent</SheetTitle>
              {agent === undefined ? null : (
                <SessionAgentPanel
                  agentId={agent.id}
                  parentAgentId={agent.parent}
                  onClose={handleCloseAgent}
                />
              )}
            </SheetContent>
          </Sheet>
        </McpIconsProvider>
      </ThreadPanelProvider>
    </SessionPaneProvider>
  )
}
