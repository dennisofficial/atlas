import {
  pushedSessionStateOf,
  type RoutineGroup,
  routineGroupOpenOf,
  routineGroupsOf,
  routineStateOf,
  searchRoutineGroupsOf,
} from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { Stack, router } from 'expo-router'
import { useState } from 'react'
import { Alert } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { DecisionsRow } from '../backlog/decisions/decisions-row'
import { TabScroll } from '../layout/tab-scroll'
import { handleNewRoutine } from '../navigation/new-routine-button'
import { EResourceState, shownResourceStateOf } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { ActionRow, Section, StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { confirmDeleteRoutine } from './confirm-delete-routine'
import { RoutineGroupSection } from './routine-group-section'
import { RoutineRow } from './routine-row'
import { editRoutineRouteOf, routineDetailRouteOf, sessionRouteOf } from './routine-routes'
import { useCollapsedRoutineGroups } from './use-collapsed-routine-groups'
import { usePullRefresh } from './use-pull-refresh'
import { useRoutineRunWatch } from './use-routine-run-watch'
import { useRoutinesResource } from './use-routines'

const alertFailure = ({ title, error }: { title: string; error: unknown }) =>
  Alert.alert(title, error instanceof Error ? error.message : undefined)

export const RoutinesScreen = () => {
  const { api } = useAuth()
  const { routines, projects, sessions, client, state, settled, loaded, reload } =
    useRoutinesResource({ api })
  const liveSessions = useRoutineRunWatch({ api, routines: loaded }) ?? sessions
  const shownState = shownResourceStateOf({ state, loaded: loaded !== null })
  const { refreshing, handleRefresh } = usePullRefresh({ settled, reload })
  const [query, setQuery] = useState('')
  const groups = searchRoutineGroupsOf({ groups: routineGroupsOf({ routines, projects }), query })
  const { collapsed, toggle: handleToggleGroup } = useCollapsedRoutineGroups()
  const now = Date.now()

  useReloadOnFocus(reload)

  const handleRunNow = async (routine: Routine) => {
    if (client === null) return
    try {
      const { sessionId } = await client.runNow({ routineId: routine.routineId })
      router.push(sessionRouteOf({ sessionId }))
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

  const handleDelete = (routine: Routine) =>
    confirmDeleteRoutine({
      name: routine.name,
      onConfirm: () => {
        if (client === null) return
        client
          .remove({ routineId: routine.routineId })
          .then(reload)
          .catch((error: unknown) =>
            alertFailure({ title: `Could not delete ${routine.name}`, error }),
          )
      },
    })

  const renderGroup = (group: RoutineGroup) => (
    <RoutineGroupSection
      key={group.key}
      name={group.name}
      count={group.routines.length}
      open={routineGroupOpenOf({ key: group.key, collapsed, query })}
      onToggle={() => handleToggleGroup(group.key)}
    >
      {group.routines.map((routine) => (
        <RoutineRow
          key={routine.routineId}
          routine={routine}
          state={routineStateOf({
            routine,
            sessionState: pushedSessionStateOf({
              sessionId: routine.lastSessionId,
              sessions: liveSessions,
            }),
          })}
          now={now}
          onOpen={() => router.push(routineDetailRouteOf({ routineId: routine.routineId }))}
          onEdit={() => router.push(editRoutineRouteOf({ routineId: routine.routineId }))}
          onRunNow={() => void handleRunNow(routine)}
          onToggleEnabled={() => void handleToggleEnabled(routine)}
          onDelete={() => handleDelete(routine)}
        />
      ))}
    </RoutineGroupSection>
  )

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh}>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: 'Search routines',
            onChangeText: (event) => setQuery(event.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
          },
        }}
      />
      {query === '' ? <DecisionsRow /> : null}
      <StatusRows state={shownState} onRetry={reload} failure="Routines could not be loaded." />
      {shownState === EResourceState.Ready && routines.length === 0 ? (
        <Section title="Routines">
          <NoteRow text="No routines yet. Agents create them with the routine tool, or create one here." />
          <ActionRow label="New routine" onPress={handleNewRoutine} />
        </Section>
      ) : null}
      {routines.length > 0 && groups.length === 0 ? (
        <Section title="Routines">
          <NoteRow text="No routines match. Clear the search to see all routines." />
        </Section>
      ) : null}
      {groups.map(renderGroup)}
    </TabScroll>
  )
}
