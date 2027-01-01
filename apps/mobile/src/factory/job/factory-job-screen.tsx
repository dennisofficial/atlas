import {
  factoryJobScheduleLineOf,
  factoryJobShippedPartialOf,
  factoryJobSwitchLockedOf,
  factoryStatusOf,
} from '@dltech/atlas-client/factory'
import { ROUTINE_RECENT_RUN_LIMIT } from '@dltech/atlas-client/routines'
import { missingSourceOf, missingSourceText } from '@dltech/atlas-core'
import type { FactoryJob, FactoryView } from '@dltech/atlas-protocol'
import {
  CardList,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack } from 'expo-router'
import { CalendarClock, CircleAlert } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { RoutineBacklog } from '../../backlog/routine-backlog'
import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { RoutineKpiSection } from '../../routines/routine-kpi-section'
import { ActionRow, EActionTone, NavRow } from '../../settings/settings-parts'
import { FactoryDecisions } from '../factory-decisions'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus, StaleNotice } from '../factory-page-status'
import { factoryJobFormRouteOf, factoryPromptRouteOf } from '../factory-routes'
import { FactoryShipped } from '../factory-shipped'
import { FactoryStatusCard } from '../factory-status-card'
import { FactoryRunList } from '../runs/factory-run-list'
import { useFactoryRuns } from '../runs/use-factory-runs'
import { useFactoryDecisions } from '../use-factory-decisions'
import { handleOpenFactorySession, useFactoryRunNow } from '../use-factory-run-now'
import { useFactoryView } from '../use-factory-view'
import { FactoryJobActions } from './factory-job-actions'
import { useFactoryJobChanges } from './use-factory-job-changes'

export const NO_KPI_NOTE = 'No readings yet. The job can track up to three KPIs.'
export const NO_JOB_NOTE = 'This job is no longer part of the factory.'

export const FactoryJobScreen = ({
  projectId,
  routineId,
}: {
  projectId: string
  routineId: string
}) => {
  const theme = useTheme()
  const barWidth = useContentWidth()
  const factory = useFactoryView(projectId)
  const { decisions, failed, reload } = useFactoryDecisions({
    client: factory.client,
    projectId,
    routineId,
  })
  const { starting, runNow } = useFactoryRunNow(factory.client)
  const changes = useFactoryJobChanges(factory.client)
  const { view, page } = factory
  const job = view?.jobs.find((entry) => entry.routine.routineId === routineId) ?? null
  const history = useFactoryRuns({
    client: factory.client,
    jobs: job === null ? null : [job],
    sessions: factory.sessions,
    perJob: ROUTINE_RECENT_RUN_LIMIT,
    limit: ROUTINE_RECENT_RUN_LIMIT,
  })

  const handleReload = () => {
    factory.reload()
    reload()
    history.reload()
  }

  const handleRefresh = () => {
    factory.handleRefresh()
    reload()
    history.reload()
  }

  const handleEdit = () => router.push(factoryJobFormRouteOf({ projectId, routineId }))

  const renderJob = ({ shown, held }: { shown: FactoryView; held: FactoryJob }) => {
    const { routine } = held
    const factoryOn = shown.factory?.enabled === true
    const kind = routine.jobKind
    const missing = kind ? missingSourceOf({ kind, missing: shown.missingSources }) : null
    const status = factoryStatusOf({
      jobs: [held],
      decisionCount: null,
      shippedCount: 0,
      now: Date.now(),
      timeZone: DEVICE_TIME_ZONE,
    })
    const runName = () => void runNow({ routineId, name: routine.name })
    return (
      <>
        <View style={styles.heading}>
          <Text size={ETextRole.Lg} weight={EFontWeight.Semibold} accessibilityRole="header">
            {routine.name}
          </Text>
          <View style={styles.schedule}>
            <Icon icon={CalendarClock} color={theme.mutedForeground} size={14} />
            <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.line}>
              {factoryJobScheduleLineOf({ job: held, factoryOn })}
            </Text>
          </View>
        </View>
        <FactoryJobActions
          enabled={routine.enabled}
          factoryOn={factoryOn}
          starting={starting}
          switching={changes.switching}
          locked={factoryJobSwitchLockedOf({
            missing,
            enabled: routine.enabled,
            savedEnabled: routine.enabled,
          })}
          onEdit={handleEdit}
          onRunNow={runName}
          onToggle={() => void changes.toggle(held)}
        />
        {kind && missing !== null ? (
          <View style={styles.schedule} accessible>
            <Icon icon={CircleAlert} color={theme.warning} size={16} />
            <Text size={ETextRole.Sm} style={styles.line}>
              {missingSourceText({ kind, source: missing })}
            </Text>
          </View>
        ) : null}
        <CardList>
          <NavRow
            label="What the job is told"
            onPress={() => router.push(factoryPromptRouteOf({ projectId, routineId }))}
          />
        </CardList>
        <FactoryDecisions
          items={decisions?.entries ?? []}
          total={decisions?.total ?? 0}
          partial={decisions?.partial ?? null}
          opensFirst
          reload={handleReload}
        />
        {status === null ? null : (
          <FactoryStatusCard
            status={status}
            retrying={starting}
            onRetryJob={runName}
            onOpenSession={handleOpenFactorySession}
          />
        )}
        <FactoryShipped
          items={shown.shipped.filter((item) => item.routineId === routineId)}
          since={factory.since}
          partial={factoryJobShippedPartialOf({
            loaded: shown.shipped.length,
            total: shown.shippedTotal,
          })}
        />
        {(routine.kpis?.length ?? 0) > 0 ? (
          <RoutineKpiSection
            kpis={routine.kpis}
            onRemove={(key) => void changes.removeKpi({ routineId, key })}
          />
        ) : (
          <View style={styles.kpis}>
            <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
              KPIs
            </Text>
            <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
              {NO_KPI_NOTE}
            </Text>
          </View>
        )}
        <RoutineBacklog
          projectId={projectId}
          routineId={routineId}
          hidesDecisions={decisions !== null && decisions.partial === null}
        />
        <View style={styles.runs}>
          <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
            Recent runs
          </Text>
          <FactoryRunList runs={history.runs} failed={history.failed} onRetry={history.reload} />
        </View>
        <CardList>
          <ActionRow
            label="Remove job"
            tone={EActionTone.Destructive}
            loading={changes.removing}
            onPress={() => changes.confirmRemove(held)}
          />
        </CardList>
      </>
    )
  }

  const renderBody = () => {
    if (page !== EFactoryPage.Ready || view === null) {
      return <FactoryPageStatus page={page} onRetry={factory.reload} />
    }
    if (job === null) {
      return (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
          {NO_JOB_NOTE}
        </Text>
      )
    }
    return renderJob({ shown: view, held: job })
  }

  return (
    <TabScroll refreshing={factory.refreshing} onRefresh={handleRefresh} avoidsKeyboard>
      <Stack.Screen options={pushedHeaderOptionsOf({ title: 'Job', barWidth })} />
      <StaleNotice stale={factory.stale || failed} onRetry={handleReload} />
      {renderBody()}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  heading: {
    gap: space(1),
    paddingHorizontal: space(1),
  },
  schedule: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(1),
  },
  line: {
    flexShrink: 1,
  },
  kpis: {
    gap: space(1),
    paddingHorizontal: space(1),
  },
  runs: {
    gap: space(2),
  },
})
