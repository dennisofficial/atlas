import type { SessionStatusOutput, SessionViewOutput } from '@dltech/atlas-protocol'
import { sessionViewModelOf } from '@dltech/atlas-session-details'
import { useMemo } from 'react'

import { BackgroundSection } from './sections/background-section'
import { ChangesSection } from './sections/changes-section'
import { ContextSection } from './sections/context-section'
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
  return (
    <>
      <UsageSection sessionId={sessionId} spend={model.spend} compute={model.compute} />
      <PodSection sessionId={sessionId} view={model} status={status} />
      <TodoSection tasks={model.plan} />
      <PullRequestsSection
        sessionId={sessionId}
        entries={model.entries}
        subscriptionRows={model.subscriptionRows}
        branch={model.branch}
      />
      <ChangesSection sessionId={sessionId} viewCheckouts={view?.checkouts} status={status} />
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
    </>
  )
}
