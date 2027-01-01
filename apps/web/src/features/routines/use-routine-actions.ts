'use client'

import { oneRunAtATime } from '@dltech/atlas-client/routines'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import type { Routine } from '@dltech/atlas-protocol'

import { sessionHref } from '@/features/shell/session-rows'
import { messageOf } from '@/features/threads/data/message-of'

import { useRemoveRoutineKpi, useRunRoutineNow, useUpdateRoutine } from './data/routines-api'

const handleFailure = (failure: unknown) => toast.error(messageOf(failure))

export function useRoutineActions({ routineId }: Pick<Routine, 'routineId'>) {
  const router = useRouter()
  const run = useRunRoutineNow()
  const update = useUpdateRoutine()
  const removeKpi = useRemoveRoutineKpi()
  const [guard] = useState(oneRunAtATime)

  return {
    starting: run.isPending,
    runNow: () => {
      void guard({
        key: routineId,
        request: () =>
          run
            .mutateAsync(routineId)
            .then(({ sessionId }) => router.push(sessionHref(sessionId)))
            .catch((failure: unknown) => void handleFailure(failure)),
      })
    },
    resume: () => {
      update.mutateAsync({ routineId, enabled: true }).catch(handleFailure)
    },
    removeKpi: (key: string) => {
      removeKpi.mutateAsync({ routineId, key }).catch(handleFailure)
    },
  }
}
