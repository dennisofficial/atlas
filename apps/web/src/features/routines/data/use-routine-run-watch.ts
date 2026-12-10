'use client'

import { createRoutineRunWatch } from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useSessions } from '@/features/shell/use-sessions'
import { ROUTINES_KEY } from '@/lib/cloud-keys'
import { useInvalidateCloud } from '@/lib/use-invalidate-cloud'

import { routineRunsKeyOf } from './routines-api'

const loadedRoutines = (client: QueryClient): readonly Routine[] | undefined =>
  client.getQueryData<{ value: readonly Routine[] }>([ROUTINES_KEY])?.value

export function useRoutineRunWatch(): void {
  const client = useQueryClient()
  const invalidate = useInvalidateCloud()
  const sessions = useSessions()
  const [watch] = useState(createRoutineRunWatch)

  useEffect(() => {
    const routines = loadedRoutines(client)
    if (routines === undefined) return
    const routineIds = watch.observe({ sessions, routines })
    if (routineIds.length === 0) return
    void invalidate([ROUTINES_KEY, ...routineIds.map(routineRunsKeyOf)])
  }, [client, invalidate, sessions, watch])
}
