'use client'

import { useRouter } from 'next/navigation'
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

  return {
    starting: run.isPending,
    runNow: () => {
      run
        .mutateAsync(routineId)
        .then(({ sessionId }) => router.push(sessionHref(sessionId)))
        .catch(handleFailure)
    },
    resume: () => {
      update.mutateAsync({ routineId, enabled: true }).catch(handleFailure)
    },
    removeKpi: (key: string) => {
      removeKpi.mutateAsync({ routineId, key }).catch(handleFailure)
    },
  }
}
