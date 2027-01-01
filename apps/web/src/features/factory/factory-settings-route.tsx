'use client'

import { useRouter } from 'next/navigation'

import { useRouteParam } from '@/lib/route-param'
import { EQueryState } from '@/lib/use-cloud-query'

import { useFactory } from './data/factory-api'
import { PageFrame } from '@/features/routines/parts/page-frame'
import { factoryHref, factoryProjectHref } from './factory-href'
import { FactorySetup } from './factory-setup'
import { FactoryFailure, FactorySkeleton } from './factory-states'

export function FactorySettingsRoute() {
  const projectId = useRouteParam('projectId')
  const router = useRouter()
  const query = useFactory({ projectId, since: null })
  const view = query.state === EQueryState.Ready ? query.data : null
  const handleLeave = () => router.push(factoryProjectHref(projectId))

  return (
    <PageFrame
      headingCrumb={false}
      crumbs={[
        { label: 'Factory', href: factoryHref },
        ...(view === null
          ? []
          : [{ label: view.projectName, href: factoryProjectHref(projectId) }]),
        { label: 'Settings' },
      ]}
    >
      {query.state === EQueryState.Loading ? <FactorySkeleton /> : null}
      {query.state === EQueryState.Failed ? (
        <FactoryFailure error={query.error} what="this project" onRetry={query.reload} />
      ) : null}
      {view === null ? null : (
        <FactorySetup key={projectId} view={view} onDone={handleLeave} onCancel={handleLeave} />
      )}
    </PageFrame>
  )
}
