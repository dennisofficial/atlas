'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { useClock } from '@/features/shell/use-clock'
import { useRouteParam } from '@/lib/route-param'
import { EQueryState } from '@/lib/use-cloud-query'

import { useFactory, useFactoryList } from './data/factory-api'
import { useFactorySince } from './data/factory-since'
import { PageFrame } from '@/features/routines/parts/page-frame'
import { factoryHref } from './factory-href'
import { FactoryProject, FactoryProjectActions } from './factory-project'
import { FactorySetup } from './factory-setup'
import { StaleNotice, hasRefreshFailed } from '@/features/routines/parts/stale-notice'
import { FactoryFailure, FactorySkeleton } from './factory-states'

export function FactoryProjectRoute() {
  const projectId = useRouteParam('projectId')
  const router = useRouter()
  const since = useFactorySince()
  const query = useFactory({ projectId, since })
  const list = useFactoryList(since)
  const now = useClock()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [runsOpen, setRunsOpen] = useState(false)

  const view = query.state === EQueryState.Ready ? query.data : null
  const unset = view !== null && view.factory === null
  const crumbs = [
    { label: 'Factory', href: factoryHref },
    ...(view === null ? [] : [{ label: view.projectName }]),
  ]

  return (
    <PageFrame
      crumbs={crumbs}
      headingCrumb={view !== null && !unset}
      actions={
        view === null || unset ? undefined : (
          <FactoryProjectActions projectId={projectId} onRuns={() => setRunsOpen(true)} />
        )
      }
    >
      <StaleNotice queries={[query, list]} />
      {query.state === EQueryState.Loading ? <FactorySkeleton /> : null}
      {query.state === EQueryState.Failed ? (
        <FactoryFailure error={query.error} what="this project" onRetry={query.reload} />
      ) : null}
      {view === null ? null : unset ? (
        <FactorySetup
          key={projectId}
          view={view}
          onDone={() => {}}
          onCancel={() => router.push(factoryHref)}
        />
      ) : (
        <FactoryProject
          key={projectId}
          view={view}
          list={list}
          stale={hasRefreshFailed(query) || hasRefreshFailed(list)}
          sinceVisit={since !== null}
          runsOpen={runsOpen}
          onRunsOpenChange={setRunsOpen}
          now={now}
          timeZone={timeZone}
        />
      )}
    </PageFrame>
  )
}
