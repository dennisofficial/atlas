'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'

import { viewModelFixture } from './__tests__/fixture'
import { SessionFileViewer } from './context-viewer'
import { ESessionPaneTab } from './pane-tab'
import { useSessionPane } from './pane-state'
import { SessionPaneProvider } from './pane-value'
import { SessionCheckoutScope } from './checkout-scope'
import { SessionPaneLayout } from './session-pane-layout'
import {
  installStoryFixture,
  STORY_CONTEXT_PATH,
  STORY_SESSION_ID,
  STORY_STATUS,
  STORY_VIEW,
} from './session-file-viewer.story-fixtures'
import { useSessionPaneWiring, type PaneSnapshot } from './use-session-pane-wiring'

const snapshot: PaneSnapshot = {
  view: STORY_VIEW,
  status: STORY_STATUS,
  shells: {},
  foldable: [],
  events: [],
}

const model = viewModelFixture({ branch: 'atlas/changes-folder-default' })

const transcript = [
  'The transcript stays behind the viewer, so closing a file returns you to the same reading position.',
  'Changes shows the branch diff for the checkout, and opening a file keeps the diff list on the side at desktop width.',
  'At mobile width the panel opens as a sheet, and opening a file closes the sheet to reveal the same viewer.',
]

function TranscriptFixture() {
  return (
    <div
      data-transcript
      className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4 overflow-auto px-6 py-10"
    >
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        Representative transcript fixture, not a live session
      </p>
      {transcript.map((text) => (
        <article key={text} className="rounded-xl bg-card px-4 py-3 ring-1 ring-border">
          <p className="text-sm leading-6 text-foreground">{text}</p>
        </article>
      ))}
    </div>
  )
}

function StoryControls(props: {
  onFiles: () => void
  onChanges: () => void
  onContext: () => void
  onOpenPanel: () => void
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2">
      <span className="mr-2 font-mono text-xs text-muted-foreground">{STORY_SESSION_ID}</span>
      <Button data-story-control="files-tab" variant="outline" size="sm" onClick={props.onFiles}>
        Files tab
      </Button>
      <Button
        data-story-control="changes-tab"
        variant="outline"
        size="sm"
        onClick={props.onChanges}
      >
        Changes tab
      </Button>
      <Button
        data-story-control="open-context"
        variant="outline"
        size="sm"
        onClick={props.onContext}
      >
        Open context file
      </Button>
      <Button
        data-story-control="open-panel"
        variant="outline"
        size="sm"
        onClick={props.onOpenPanel}
      >
        Open session panel
      </Button>
    </div>
  )
}

function PanePreview() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity } },
      }),
  )
  const pane = useSessionPane(STORY_SESSION_ID)
  const wiring = useSessionPaneWiring({
    sessionId: STORY_SESSION_ID,
    title: 'File viewer browser fixture',
    startedAt: '2026-12-01T09:00:00.000Z',
    projectId: 'proj-story',
    model,
    snapshot,
    mainThreadId: undefined,
    pane,
  })
  const viewer = wiring.paneValue.fileViewer
  const handleFiles = () => pane.openTab(ESessionPaneTab.Files)
  const handleChanges = () => pane.openTab(ESessionPaneTab.Changes)
  const handleContext = () => viewer.view(STORY_CONTEXT_PATH)
  const handleOpenPanel = pane.openPane

  return (
    <QueryClientProvider client={queryClient}>
      <SessionPaneProvider value={wiring.paneValue}>
        <SessionCheckoutScope>
          <div className="relative flex h-dvh min-h-0 flex-col bg-background text-foreground">
            <StoryControls
              onFiles={handleFiles}
              onChanges={handleChanges}
              onContext={handleContext}
              onOpenPanel={handleOpenPanel}
            />
            <SessionPaneLayout
              tab={pane.tab}
              setTab={pane.setTab}
              sheetOpen={pane.sheetOpen}
              setSheetOpen={pane.setSheetOpen}
              layout={pane.layout}
              rememberLayout={pane.rememberLayout}
              collapsed={pane.collapsed}
              setCollapsed={pane.setCollapsed}
            >
              <div className="@container relative flex min-h-0 flex-1 flex-col">
                <SessionFileViewer
                  sessionId={STORY_SESSION_ID}
                  target={viewer.target}
                  reserveDetails={false}
                  onClose={viewer.close}
                />
                <TranscriptFixture />
              </div>
            </SessionPaneLayout>
          </div>
        </SessionCheckoutScope>
      </SessionPaneProvider>
    </QueryClientProvider>
  )
}

const meta = {
  title: 'Sessions/File viewer',
  parameters: { layout: 'fullscreen' },
  beforeEach: () => installStoryFixture(),
}

export default meta

export const FilesAndChanges = { render: () => <PanePreview /> }

export const MobileSheet = { render: () => <PanePreview /> }
