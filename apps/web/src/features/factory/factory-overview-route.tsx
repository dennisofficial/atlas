'use client'

import { useClock } from '@/features/shell/use-clock'
import { useRoutines } from '@/features/routines/data/routines-api'
import { EQueryState } from '@/lib/use-cloud-query'

import { useFactoryList } from './data/factory-api'
import { useFactorySince } from './data/factory-since'
import { FactoryFrame } from './factory-frame'
import { FactoryOverview } from './factory-overview'
import { FactoryFailure, FactorySkeleton } from './factory-states'

export function FactoryOverviewRoute() {
  const since = useFactorySince()
  const query = useFactoryList(since)
  const routines = useRoutines()
  const now = useClock()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  return (
    <FactoryFrame crumbs={[{ label: 'Factory' }]}>
      {query.state === EQueryState.Loading ? <FactorySkeleton /> : null}
      {query.state === EQueryState.Failed ? (
        <FactoryFailure error={query.error} what="the factory" onRetry={query.reload} />
      ) : null}
      {query.state === EQueryState.Ready ? (
        <FactoryOverview
          list={query.data}
          routines={routines.data ?? []}
          now={now}
          timeZone={timeZone}
        />
      ) : null}
    </FactoryFrame>
  )
}
