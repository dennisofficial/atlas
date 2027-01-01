'use client'

import { toast } from 'sonner'

import type { Routine } from '@dltech/atlas-protocol'

import { messageOf } from '@/features/threads/data/message-of'

import { useRemoveRoutineKpi } from './data/routines-api'
import { RoutineKpiSection } from './routine-kpi-section'

export function RoutineKpis({ routine }: { routine: Routine }) {
  const remove = useRemoveRoutineKpi()

  const handleRemove = (key: string) => {
    remove
      .mutateAsync({ routineId: routine.routineId, key })
      .catch((failure: unknown) => toast.error(messageOf(failure)))
  }

  return <RoutineKpiSection kpis={routine.kpis} onRemove={handleRemove} />
}
