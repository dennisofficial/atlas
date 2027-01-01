'use client'

import { Wrench } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'

import { useClock } from '@/features/shell/use-clock'
import { useRouteParam } from '@/lib/route-param'
import { EQueryState } from '@/lib/use-cloud-query'

import { useFactory, useFactoryList } from './data/factory-api'
import { useFactorySince } from './data/factory-since'
import { FactoryFrame } from './factory-frame'
import { factoryHref, factoryProjectHref } from './factory-href'
import { FactoryJobDetail } from './factory-job'
import { FactoryFailure, FactorySkeleton } from './factory-states'

function JobGone({ projectHref }: { projectHref: string }) {
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia>
          <Wrench aria-hidden className="size-5 text-foreground/70" />
        </EmptyMedia>
        <EmptyTitle>This job is gone</EmptyTitle>
        <EmptyDescription>
          It was removed. Its backlog items, sessions and pull requests stay in the project.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" nativeButton={false} render={<Link href={projectHref} />}>
          Back to the project
        </Button>
      </EmptyContent>
    </Empty>
  )
}

export function FactoryJobRoute() {
  const projectId = useRouteParam('projectId')
  const routineId = useRouteParam('routineId')
  const router = useRouter()
  const since = useFactorySince()
  const query = useFactory({ projectId, since })
  const list = useFactoryList(since)
  const now = useClock()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [removed, setRemoved] = useState(false)

  const view = query.state === EQueryState.Ready ? query.data : null
  const exists = view?.jobs.some((job) => job.routine.routineId === routineId) === true
  const decisions = (list.data?.decisions ?? []).filter(
    (entry) => entry.projectId === projectId && entry.routineId === routineId,
  )
  const projectHref = factoryProjectHref(projectId)
  const handleRemoved = () => {
    setRemoved(true)
    router.push(projectHref)
  }

  return (
    <FactoryFrame
      headingCrumb={false}
      crumbs={[
        { label: 'Factory', href: factoryHref },
        ...(view === null ? [] : [{ label: view.projectName, href: projectHref }]),
        { label: 'Job' },
      ]}
    >
      {query.state === EQueryState.Loading || removed ? <FactorySkeleton /> : null}
      {query.state === EQueryState.Failed ? (
        <FactoryFailure error={query.error} what="this job" onRetry={query.reload} />
      ) : null}
      {view === null || removed ? null : exists ? (
        <FactoryJobDetail
          key={routineId}
          view={view}
          routineId={routineId}
          decisions={decisions}
          sinceVisit={since !== null}
          onRemoved={handleRemoved}
          now={now}
          timeZone={timeZone}
        />
      ) : (
        <JobGone projectHref={projectHref} />
      )}
    </FactoryFrame>
  )
}
