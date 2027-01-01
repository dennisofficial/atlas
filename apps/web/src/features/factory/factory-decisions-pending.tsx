'use client'

import type { FactoryListOutput } from '@dltech/atlas-protocol'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'

import { LoadingRegion } from '@/features/settings/data/shared/query-gate'
import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

import { FactoryFailure } from './factory-states'

export function FactoryDecisionsPending({ list }: { list: CloudQuery<FactoryListOutput> }) {
  if (list.state === EQueryState.Ready) return null
  if (list.state === EQueryState.Failed) {
    return <FactoryFailure error={list.error} what="the decisions" onRetry={list.reload} />
  }
  return (
    <LoadingRegion label="the decisions">
      <Skeleton className="h-24 w-full rounded-xl" />
    </LoadingRegion>
  )
}
