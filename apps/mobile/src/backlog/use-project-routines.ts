import { useCallback } from 'react'

import type { Routine } from '@dltech/atlas-protocol'

import { useRoutinesVersion } from '../routines/routine-changes'
import { useApiResource } from '../settings/use-api-resource'
import { useBacklogClient } from './use-backlog-client'

export const useProjectRoutines = (projectId: string | undefined): readonly Routine[] => {
  const client = useBacklogClient()
  const version = useRoutinesVersion()
  const load = useCallback(
    async () => (client === null || projectId === undefined ? [] : client.routines({ projectId })),
    [client, projectId],
  )
  return useApiResource({ load, deps: [load, version] }).data ?? []
}
