import type { SessionStatusOutput, SessionViewOutput } from '@dltech/atlas-protocol'
import { sessionViewModelOf, withPolledCoverage } from '@dltech/atlas-session-details'
import { useMemo } from 'react'

import { useRepoTracking } from '../sessions/use-repo-tracking'

import { BackgroundSection } from './sections/background-section'
import { ContextSection } from './sections/context-section'
import { McpTasksSection } from './sections/mcp-tasks-section'
import { CrewSection } from './sections/crew-section'
import { PodSection } from './sections/pod-section'
import { PullRequestsSection } from './sections/pull-requests-section'
import { ServicesSection } from './sections/services-section'
import { SubscriptionsSection } from './sections/subscriptions-section'
import { TodoSection } from './sections/todo-section'
import { UsageSection } from './sections/usage-section'
import type { TDetailsFeed } from './use-details-feed'

export type TDetailsBodyProps = {
  sessionId: string
  view: SessionViewOutput | null
  status: SessionStatusOutput | undefined
  feed: TDetailsFeed
}

export const DetailsBody = ({ sessionId, view, status, feed }: TDetailsBodyProps) => {
  const model = useMemo(() => sessionViewModelOf(view ?? undefined), [view])
  const repos = useMemo(() => model.entries.map((entry) => entry.repo), [model])
  const { tracking } = useRepoTracking({ repos })
  const entries = useMemo(
    () => withPolledCoverage({ entries: model.entries, tracking }),
    [model.entries, tracking],
  )
  return (
    <>
      <UsageSection sessionId={sessionId} spend={model.spend} compute={model.compute} />
      <PodSection sessionId={sessionId} view={model} status={status} feed={feed} />
      <TodoSection tasks={model.plan} />
      <PullRequestsSection
        sessionId={sessionId}
        entries={entries}
        subscriptionRows={model.subscriptionRows}
        branch={model.branch}
      />
      <ContextSection
        sessionId={sessionId}
        changed={feed.contextChanged}
        turnEnds={feed.turnEnds}
      />
      <SubscriptionsSection sessionId={sessionId} rows={model.subscriptionRows} />
      <ServicesSection
        sessionId={sessionId}
        rows={model.serviceRows}
        previews={model.previews}
        status={status}
      />
      <CrewSection sessionId={sessionId} rows={model.crewRows} roster={model.crew} />
      <BackgroundSection sessionId={sessionId} rows={model.shellRows} tails={feed.shellTails} />
      <McpTasksSection sessionId={sessionId} rows={model.mcpTaskRows} />
    </>
  )
}
