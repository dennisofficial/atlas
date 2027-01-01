import { oneRunAtATime } from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { router } from 'expo-router'
import { useState } from 'react'
import { Alert } from 'react-native'

import { handleOpenSession } from '../routine-parts/open-session'
import { confirmDeleteRoutine } from './confirm-delete-routine'
import type { RoutinesApi } from './routines-api'

const alertFailure = ({ title, error }: { title: string; error: unknown }) =>
  Alert.alert(title, error instanceof Error ? error.message : undefined)

export const useRoutineActions = ({
  client,
  routine,
  reload,
}: {
  client: RoutinesApi | null
  routine: Routine | null
  reload: () => void
}) => {
  const [starting, setStarting] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [guard] = useState(oneRunAtATime)

  const runNow = async () => {
    if (client === null || routine === null) return
    await guard({
      key: routine.routineId,
      request: async () => {
        setStarting(true)
        try {
          const { sessionId } = await client.runNow({ routineId: routine.routineId })
          handleOpenSession(sessionId)
        } catch (error) {
          alertFailure({ title: `Could not run ${routine.name}`, error })
        } finally {
          setStarting(false)
        }
      },
    })
  }

  const toggle = async () => {
    if (client === null || routine === null) return
    const { routineId, name, enabled } = routine
    setSwitching(true)
    try {
      await client.setEnabled({ routineId, enabled: !enabled })
      reload()
    } catch (error) {
      alertFailure({ title: `Could not ${enabled ? 'pause' : 'resume'} ${name}`, error })
    } finally {
      setSwitching(false)
    }
  }

  const removeKpi = async (key: string) => {
    if (client === null || routine === null) return
    try {
      await client.removeKpi({ routineId: routine.routineId, key })
      reload()
    } catch (error) {
      alertFailure({ title: 'Could not remove the KPI', error })
    }
  }

  const remove = async () => {
    if (client === null || routine === null) return
    setDeleting(true)
    try {
      await client.remove({ routineId: routine.routineId })
      router.back()
    } catch (error) {
      alertFailure({ title: `Could not delete ${routine.name}`, error })
      setDeleting(false)
    }
  }

  const confirmRemove = () => {
    if (routine === null) return
    confirmDeleteRoutine({ name: routine.name, onConfirm: () => void remove() })
  }

  return {
    starting,
    switching,
    deleting,
    runNow: () => void runNow(),
    toggle: () => void toggle(),
    removeKpi: (key: string) => void removeKpi(key),
    confirmRemove,
  }
}
