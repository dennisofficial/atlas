import {
  pushedSessionStateOf,
  type RoutineGroup,
  routineGroupsOf,
  routineStateOf,
} from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Alert } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { TabScroll } from '../layout/tab-scroll'
import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { Section, StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { RoutineRow } from './routine-row'
import { useRoutinesResource } from './use-routines'

const alertFailure = ({ title, error }: { title: string; error: unknown }) =>
  Alert.alert(title, error instanceof Error ? error.message : undefined)

export const RoutinesScreen = () => {
  const { api } = useAuth()
  const { routines, projects, sessions, client, state, reload } = useRoutinesResource({ api })
  const [refreshing, setRefreshing] = useState(false)
  const now = Date.now()

  useReloadOnFocus(reload)

  useEffect(() => {
    if (refreshing && state !== EResourceState.Loading) setRefreshing(false)
  }, [refreshing, state])

  const handleRefresh = useCallback(() => {
    setRefreshing(true)
    reload()
  }, [reload])

  const handleRunNow = async (routine: Routine) => {
    if (client === null) return
    try {
      const { sessionId } = await client.runNow({ routineId: routine.routineId })
      router.push({ pathname: '/sessions/[id]', params: { id: sessionId } })
    } catch (error) {
      alertFailure({ title: `Could not run ${routine.name}`, error })
    }
  }

  const handleToggleEnabled = async (routine: Routine) => {
    if (client === null) return
    try {
      await client.setEnabled({ routineId: routine.routineId, enabled: !routine.enabled })
      reload()
    } catch (error) {
      const verb = routine.enabled ? 'pause' : 'resume'
      alertFailure({ title: `Could not ${verb} ${routine.name}`, error })
    }
  }

  const renderGroup = (group: RoutineGroup) => (
    <Section key={group.key} title={group.name}>
      {group.routines.map((routine) => (
        <RoutineRow
          key={routine.routineId}
          routine={routine}
          state={routineStateOf({
            routine,
            sessionState: pushedSessionStateOf({ sessionId: routine.lastSessionId, sessions }),
          })}
          now={now}
          onRunNow={() => void handleRunNow(routine)}
          onToggleEnabled={() => void handleToggleEnabled(routine)}
        />
      ))}
    </Section>
  )

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh}>
      <StatusRows state={state} onRetry={reload} failure="Routines could not be loaded." />
      {state === EResourceState.Ready && routines.length === 0 ? (
        <Section title="Routines">
          <NoteRow text="No routines yet. Agents create them with the routine tool, or create one on web." />
        </Section>
      ) : null}
      {routineGroupsOf({ routines, projects }).map(renderGroup)}
    </TabScroll>
  )
}
