import {
  pushedSessionStateOf,
  routineCurrentRunOf,
  routineModelLineOf,
  routineStateOf,
} from '@dltech/atlas-client/routines'
import { isRoutineFinished } from '@dltech/atlas-protocol'
import { router, Stack } from 'expo-router'
import { useMemo, useState } from 'react'
import { Alert } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { RoutineBacklog } from '../backlog/routine-backlog'
import { useModels } from '../composer/use-models'
import { TabScroll } from '../layout/tab-scroll'
import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { shownResourceStateOf } from '../settings/api-resource-state'
import { HeaderAction } from '../settings/header-action'
import { StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { confirmDeleteRoutine } from './confirm-delete-routine'
import {
  RoutineActionsSection,
  RoutineCurrentRunSection,
  RoutineFactsSection,
  RoutinePromptSection,
  RoutineRunsSection,
} from './routine-detail-sections'
import { RoutineKpiSection } from './routine-kpi-section'
import { editRoutineRouteOf, sessionRouteOf } from './routine-routes'
import { usePullRefresh } from './use-pull-refresh'
import { useRoutineDetailResource } from './use-routine-detail'
import { useRoutineRunWatch } from './use-routine-run-watch'

const alertFailure = ({ title, error }: { title: string; error: unknown }) =>
  Alert.alert(title, error instanceof Error ? error.message : undefined)

const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))

export const RoutineDetailScreen = ({ routineId }: { routineId: string }) => {
  const barWidth = useContentWidth()
  const { api } = useAuth()
  const { models } = useModels()
  const { detail, runs, state, settled, runsState, runsLoaded, client, reload } =
    useRoutineDetailResource({ api, routineId })
  const { refreshing, handleRefresh } = usePullRefresh({ settled, reload })
  const [starting, setStarting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const now = Date.now()

  useReloadOnFocus(reload)

  const routine = detail?.routine ?? null
  const watched = useMemo(() => (routine === null ? null : [routine]), [routine])
  const liveSessions = useRoutineRunWatch({ api, routines: watched })

  const handleRunNow = async () => {
    if (client === null || routine === null) return
    setStarting(true)
    try {
      const { sessionId } = await client.runNow({ routineId })
      handleOpenSession(sessionId)
    } catch (error) {
      alertFailure({ title: `Could not run ${routine.name}`, error })
    } finally {
      setStarting(false)
    }
  }

  const handleToggleEnabled = async () => {
    if (client === null || routine === null) return
    try {
      await client.setEnabled({ routineId, enabled: !routine.enabled })
      reload()
    } catch (error) {
      const verb = routine.enabled ? 'pause' : 'resume'
      alertFailure({ title: `Could not ${verb} ${routine.name}`, error })
    }
  }

  const deleteRoutine = async () => {
    if (client === null || routine === null) return
    setDeleting(true)
    try {
      await client.remove({ routineId })
      router.back()
    } catch (error) {
      alertFailure({ title: `Could not delete ${routine.name}`, error })
      setDeleting(false)
    }
  }

  const handleDelete = () => {
    if (routine === null) return
    confirmDeleteRoutine({ name: routine.name, onConfirm: () => void deleteRoutine() })
  }

  const handleEdit = () => router.push(editRoutineRouteOf({ routineId }))

  const removeKpi = async (key: string) => {
    if (client === null) return
    try {
      await client.removeKpi({ routineId, key })
      reload()
    } catch (error) {
      alertFailure({ title: 'Could not remove the KPI', error })
    }
  }

  const renderDetail = () => {
    if (detail === null || routine === null) return null
    const sessionState = pushedSessionStateOf({
      sessionId: routine.lastSessionId,
      sessions: liveSessions ?? detail.sessions,
    })
    const projectName =
      detail.projects.find((project) => project.id === routine.projectId)?.name ?? routine.projectId
    return (
      <>
        <RoutineFactsSection
          routine={routine}
          state={routineStateOf({ routine, sessionState })}
          projectName={projectName}
          modelLine={routineModelLineOf({ routine, models })}
          now={now}
        />
        <RoutineCurrentRunSection
          currentRun={routineCurrentRunOf({
            routine,
            sessionState,
            now,
            timeZone: routine.timezone,
          })}
          onOpenSession={handleOpenSession}
        />
        <RoutineKpiSection kpis={routine.kpis} onRemove={(key) => void removeKpi(key)} />
        <RoutineBacklog projectId={routine.projectId} routineId={routine.routineId} />
        <RoutineActionsSection
          enabled={routine.enabled}
          finished={isRoutineFinished(routine)}
          running={starting}
          deleting={deleting}
          onRunNow={() => void handleRunNow()}
          onToggleEnabled={() => void handleToggleEnabled()}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
        <RoutineRunsSection
          runs={runs}
          state={shownResourceStateOf({ state: runsState, loaded: runsLoaded })}
          timeZone={routine.timezone}
          onRetry={reload}
          onOpenSession={handleOpenSession}
        />
        <RoutinePromptSection prompt={routine.prompt} />
      </>
    )
  }

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh} avoidsKeyboard>
      <Stack.Screen
        options={pushedHeaderOptionsOf({
          title: routine?.name ?? 'Routine',
          barWidth,
          buttons: routine === null ? 1 : 2,
        })}
      />
      {routine === null ? null : (
        <HeaderAction
          label="Edit"
          symbol="pencil"
          accessibilityLabel="Edit routine"
          onPress={handleEdit}
        />
      )}
      {routine === null ? (
        <StatusRows state={state} onRetry={reload} failure="This routine could not be loaded." />
      ) : null}
      {renderDetail()}
    </TabScroll>
  )
}
