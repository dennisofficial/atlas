import { factoryDecisionsOf } from '@dltech/atlas-client/factory'
import { useMemo } from 'react'

import type { FactoryApi } from './factory-api'
import { EFactoryPage } from './factory-page-state'
import { useFactoryResource } from './use-factory-resource'

export const useFactoryDecisions = ({
  client,
  projectId,
  routineId,
}: {
  client: FactoryApi | null
  projectId: string
  routineId?: string | undefined
}) => {
  const load = useMemo(
    () => (client === null ? null : () => client.list({ since: null })),
    [client],
  )
  const { data, page, stale, reload } = useFactoryResource(load)
  const decisions = useMemo(
    () => (data === null ? null : factoryDecisionsOf({ list: data, projectId, routineId })),
    [data, projectId, routineId],
  )
  const failed = stale || page === EFactoryPage.Failed
  const knownTotal = failed || decisions === null ? null : decisions.total
  return { decisions, failed, knownTotal, reload }
}
