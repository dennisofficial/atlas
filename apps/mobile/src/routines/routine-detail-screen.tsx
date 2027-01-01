import { backlogGroupsOf, EBacklogGroup } from '@dltech/atlas-client/backlog'
import {
  EStatusKind,
  routineFactsOf,
  routineHeadlineOf,
  routinePageStatusOf,
  routineRunDetailOf,
  routineShippedOf,
} from '@dltech/atlas-client/routines'
import { isRoutineFinished, type Routine, type SessionSummary } from '@dltech/atlas-protocol'
import { CardList, EFontWeight, ETextRole, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack } from 'expo-router'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { RoutineBacklogView } from '../backlog/routine-backlog'
import { useBacklogList } from '../backlog/use-backlog-list'
import { useModels } from '../composer/use-models'
import { TabScroll } from '../layout/tab-scroll'
import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { DecisionsSection } from '../routine-parts/decisions-section'
import { handleOpenSession } from '../routine-parts/open-session'
import { PageActions } from '../routine-parts/page-actions'
import { PageHeading } from '../routine-parts/page-heading'
import { PageKpis } from '../routine-parts/page-kpis'
import { RunList } from '../routine-parts/run-list'
import { ShippedList } from '../routine-parts/shipped-list'
import { StaleNotice } from '../routine-parts/stale-notice'
import { StatusCard } from '../routine-parts/status-card'
import { useVisit } from '../routine-parts/use-visit'
import { EResourceState } from '../settings/api-resource-state'
import { ActionRow, EActionTone, StatusRows } from '../settings/settings-parts'
import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { RoutinePromptDetails } from './routine-prompt-details'
import { editRoutineRouteOf } from './routine-routes'
import { usePullRefresh } from './use-pull-refresh'
import { useRoutineActions } from './use-routine-actions'
import { type IRoutineDetailResource, useRoutineDetailResource } from './use-routine-detail'
import { useRoutineRunWatch } from './use-routine-run-watch'
import { useRoutineShipped } from './use-routine-shipped'

export const NO_KPI_NOTE = 'No readings yet. The routine can track up to three KPIs.'

export const RoutineDetailScreen = ({ routineId }: { routineId: string }) => {
  const barWidth = useContentWidth()
  const { api } = useAuth()
  const { models } = useModels()
  const resource = useRoutineDetailResource({ api, routineId })
  const { detail, state, settled, client } = resource
  const routine = detail?.routine ?? null
  const projectId = routine?.projectId
  const backlog = useBacklogList({ projectId, routineId })
  const shipped = useRoutineShipped({ projectId, routineId })
  const visit = useVisit(`routine:${routineId}`)
  const watched = useMemo(() => (routine === null ? null : [routine]), [routine])
  const liveSessions = useRoutineRunWatch({ api, routines: watched })

  useReloadOnFocus(resource.reload)

  const handleReload = () => {
    resource.reload()
    backlog.reload()
    shipped.reload()
  }

  const { refreshing, handleRefresh } = usePullRefresh({ settled, reload: handleReload })
  const actions = useRoutineActions({ client, routine, reload: resource.reload })
  const projectName =
    detail?.projects.find((project) => project.id === projectId)?.name ?? projectId
  const stale = shipped.failed || (routine !== null && state === EResourceState.Failed)

  const renderRoutine = ({
    shown,
    sessions,
    runs,
    runsState,
    runsLoaded,
  }: {
    shown: Routine
    sessions: readonly SessionSummary[]
  } & Pick<IRoutineDetailResource, 'runs' | 'runsState' | 'runsLoaded'>) => {
    const now = Date.now()
    const status = routinePageStatusOf({ routine: shown, runs, sessions, now })
    const decisions =
      backlogGroupsOf(backlog.items ?? []).find(({ group }) => group === EBacklogGroup.Decisions)
        ?.items ?? []
    const handleEdit = () => router.push(editRoutineRouteOf({ routineId }))
    return (
      <>
        <PageHeading name={shown.name} scheduleLine={routineHeadlineOf({ routine: shown, now })} />
        <PageActions
          enabled={shown.enabled}
          switchable={!isRoutineFinished(shown) && status?.kind !== EStatusKind.Paused}
          starting={actions.starting}
          switching={actions.switching}
          locked={false}
          onEdit={handleEdit}
          onRunNow={actions.runNow}
          onToggle={actions.toggle}
        />
        <DecisionsSection items={decisions} opensFirst reload={handleReload} />
        {status === null ? null : (
          <StatusCard
            status={status}
            retrying={actions.starting}
            retryLabel="Retry run"
            onRetry={actions.runNow}
            onOpenSession={handleOpenSession}
            onResume={actions.toggle}
            onEdit={handleEdit}
          />
        )}
        {visit === null ? null : renderShipped({ since: visit.since, now })}
        <PageKpis kpis={shown.kpis} emptyWords={NO_KPI_NOTE} onRemove={actions.removeKpi} />
        <RoutineBacklogView
          projectId={shown.projectId}
          routineId={routineId}
          backlog={backlog}
          listedAbove={decisions.map(({ number }) => number)}
        />
        <View style={styles.runs}>
          <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
            Recent runs
          </Text>
          <RunList
            runs={
              runsLoaded
                ? runs.map((run) => ({
                    runId: run.runId,
                    at: run.at,
                    sessionId: run.sessionId,
                    ...routineRunDetailOf({ run, lastRun: null, sessions }),
                  }))
                : null
            }
            failed={runsState === EResourceState.Failed}
            timeZone={shown.timezone}
            onRetry={resource.reload}
          />
        </View>
        <RoutinePromptDetails
          facts={routineFactsOf({
            routine: shown,
            projectName: projectName ?? shown.projectId,
            models,
            now,
          })}
          prompt={shown.prompt}
        />
        <CardList>
          <ActionRow
            label="Delete routine"
            tone={EActionTone.Destructive}
            loading={actions.deleting}
            onPress={actions.confirmRemove}
          />
        </CardList>
      </>
    )
  }

  const renderShipped = ({ since, now }: { since: string | null; now: number }) => {
    const held = routineShippedOf({ items: shipped.items, total: shipped.total, since, now })
    return <ShippedList items={held.items} since={since} partial={held.note} />
  }

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh} avoidsKeyboard>
      <Stack.Screen
        options={pushedHeaderOptionsOf({
          title: projectName === undefined ? 'Routines' : `Routines · ${projectName}`,
          barWidth,
        })}
      />
      <StaleNotice stale={stale} onRetry={handleReload} />
      {detail === null ? (
        <StatusRows
          state={state}
          onRetry={resource.reload}
          failure="This routine could not be loaded."
        />
      ) : (
        renderRoutine({
          ...resource,
          shown: detail.routine,
          sessions: liveSessions ?? detail.sessions,
        })
      )}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  runs: {
    gap: space(2),
  },
})
