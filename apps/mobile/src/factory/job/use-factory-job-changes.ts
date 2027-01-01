import { router } from 'expo-router'
import { useState } from 'react'

import { alertBacklogFailure } from '../../backlog/backlog-alerts'
import { notifyRoutinesChanged } from '../../routines/routine-changes'
import { confirmDestructive } from '../../settings/confirm'
import type { FactoryApi } from '../factory-api'
import { factoryJobRemoveConfirmOf } from '@dltech/atlas-client/factory'
import type { FactoryJob } from '@dltech/atlas-protocol'

export const useFactoryJobChanges = (client: FactoryApi | null) => {
  const [switching, setSwitching] = useState(false)
  const [removing, setRemoving] = useState(false)

  const toggle = async ({ routine }: FactoryJob) => {
    if (client === null) return
    setSwitching(true)
    try {
      await client.updateJob({ routineId: routine.routineId, enabled: !routine.enabled })
      notifyRoutinesChanged()
    } catch (error) {
      const verb = routine.enabled ? 'pause' : 'resume'
      alertBacklogFailure({ title: `Could not ${verb} ${routine.name}`, error })
    } finally {
      setSwitching(false)
    }
  }

  const removeKpi = async ({ routineId, key }: { routineId: string; key: string }) => {
    if (client === null) return
    try {
      await client.routines.removeKpi({ routineId, key })
      notifyRoutinesChanged()
    } catch (error) {
      alertBacklogFailure({ title: 'Could not remove the KPI', error })
    }
  }

  const remove = async ({ routine }: FactoryJob) => {
    if (client === null) return
    setRemoving(true)
    try {
      await client.removeJob({ routineId: routine.routineId })
      router.back()
      notifyRoutinesChanged()
    } catch (error) {
      setRemoving(false)
      alertBacklogFailure({ title: `Could not remove ${routine.name}`, error })
    }
  }

  const confirmRemove = (job: FactoryJob) => {
    const { title, description, confirmLabel } = factoryJobRemoveConfirmOf(job.routine.name)
    confirmDestructive({
      title,
      message: description,
      confirmLabel,
      onConfirm: () => void remove(job),
    })
  }

  return { switching, removing, toggle, removeKpi, confirmRemove }
}
