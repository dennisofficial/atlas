import { EAgentStatus, ESubscriptionActor, ESubscriptionTone } from '@dltech/atlas-core'
import { sessionViewOutputSchema } from '@dltech/atlas-protocol'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'

import { contextFileKey, contextMirrorKey } from '../data/context-files'
import { sessionViewModelOf } from '@dltech/atlas-session-details'
import { paneValueFixture } from './__tests__/fixture'
import { SessionCheckoutScope } from './checkout-scope'
import { SessionFileViewer } from './context-viewer'
import { useSessionFileViewer } from './context-viewer-state'
import { SessionDetailsCard } from './details-card'
import realSession from './details-card.fixture.json'
import contextPaths from './details-context.fixture.json'
import checkouts from './details-checkouts.fixture.json'
import pluginViews from './details-plugins.fixture.json'
import { ThreadPanelProvider } from '@/features/threads/panel/thread-panel-context'

import { panelValueOf } from '../data/panel-value'
import { SessionPaneProvider } from './pane-value'

const sessionId = 'f44fd175-c68e-4db3-a460-7d9648dd1040'
const output = sessionViewOutputSchema.parse({
  ...realSession,
  pluginViews,
  checkouts,
  mcpTasks: [],
})
const view = sessionViewModelOf(output)
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity, enabled: false } },
})
const imagePath = 'evidence/diagram.svg'
const diagram = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="360"><rect width="960" height="360" fill="#303030"/><text x="480" y="190" fill="#eaeaea" font-family="sans-serif" font-size="40" text-anchor="middle">Context image</text></svg>`
queryClient.setQueryData(contextMirrorKey(sessionId), {
  files: [...contextPaths, imagePath].map((path) => ({ path })),
})
for (const path of contextPaths) {
  queryClient.setQueryData(contextFileKey({ sessionId, path }), {
    file: {
      type: 'text',
      path,
      content: `# ${path}\n\nA mirrored context file shown in the viewer.\n\n- one\n- two\n`,
      truncated: false,
      bytes: 64,
    },
  })
}
queryClient.setQueryData(contextFileKey({ sessionId, path: imagePath }), {
  file: {
    type: 'image',
    path: imagePath,
    url: `data:image/svg+xml,${encodeURIComponent(diagram)}`,
    downloadUrl: `data:image/svg+xml,${encodeURIComponent(diagram)}`,
    mime: 'image/svg+xml',
    bytes: diagram.length,
  },
})

function DetailsCardPreview() {
  const [added, setAdded] = useState(false)
  const [open, setOpen] = useState(true)
  const viewer = useSessionFileViewer(sessionId)
  const handleToggleRows = () => setAdded((current) => !current)
  const handleToggleCard = () => setOpen((current) => !current)
  const crewRows = added
    ? [
        {
          agentId: 'motion-demo',
          agentType: 'explore',
          intent: 'Inspect details card motion',
          status: EAgentStatus.Running,
          turns: 0,
          toolCalls: 0,
          startedAt: new Date().toISOString(),
        },
        ...view.crewRows,
      ]
    : view.crewRows
  const subscriptionRows = added
    ? [
        ...view.subscriptionRows,
        {
          id: 'motion-demo',
          createdBy: ESubscriptionActor.Operator,
          target: {},
          presentation: {
            icon: 'bell',
            tone: ESubscriptionTone.Running,
            title: 'Motion preview',
            meta: ['Story control'],
          },
        },
      ]
    : view.subscriptionRows
  const value = paneValueFixture({
    sessionId,
    title: 'T3 Code Inspiration',
    startedAt: '2026-11-27T20:28:00.000Z',
    status: output.status,
    checkouts: output.checkouts,
    fileViewer: viewer,
    view: {
      ...view,
      crewRows,
      crew: {
        running: crewRows.filter((row) => row.status === EAgentStatus.Running).length,
        total: crewRows.length,
      },
      subscriptionRows,
    },
  })
  return (
    <QueryClientProvider client={queryClient}>
      <ThreadPanelProvider value={storyPanel}>
        <SessionPaneProvider value={value}>
          <SessionCheckoutScope>
            <div
              data-theme="dark"
              className="@container relative h-[calc(100dvh-4rem)] w-full bg-background text-foreground"
            >
              <div className="flex gap-4 p-4">
                <button type="button" onClick={handleToggleRows}>
                  Toggle demo rows
                </button>
                <button type="button" onClick={handleToggleCard}>
                  Toggle details card
                </button>
              </div>
              <SessionDetailsCard
                open={open}
                onOpenChanges={() => undefined}
                viewedContextPath={viewer.path}
                onViewContextFile={viewer.toggle}
              />
              <SessionFileViewer
                sessionId={sessionId}
                target={viewer.target}
                reserveDetails={open}
                onClose={viewer.close}
              />
            </div>
          </SessionCheckoutScope>
        </SessionPaneProvider>
      </ThreadPanelProvider>
    </QueryClientProvider>
  )
}

const storyPanel = panelValueOf({
  sessionId: 'story',
  working: false,
  agentId: undefined,
  openAgent: () => undefined,
  clearAgent: () => undefined,
  openTab: () => undefined,
  requestOpen: () => undefined,
})

export default {
  title: 'Sessions/Details card',
  parameters: { layout: 'fullscreen' },
}

export const RealSession = { render: () => <DetailsCardPreview /> }
