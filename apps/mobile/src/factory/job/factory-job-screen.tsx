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
import { CircleAlert } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { RoutineBacklog } from '../../backlog/routine-backlog'
import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { DecisionsSection } from '../../routine-parts/decisions-section'
import { handleOpenSession } from '../../routine-parts/open-session'
import { PageActions } from '../../routine-parts/page-actions'
import { PageHeading } from '../../routine-parts/page-heading'
import { PageKpis } from '../../routine-parts/page-kpis'
import { RunList } from '../../routine-parts/run-list'
import { ShippedList } from '../../routine-parts/shipped-list'
import { StaleNotice } from '../../routine-parts/stale-notice'
import { StatusCard } from '../../routine-parts/status-card'
import { ActionRow, EActionTone, NavRow } from '../../settings/settings-parts'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus } from '../factory-page-status'
import { factoryJobFormRouteOf, factoryPromptRouteOf } from '../factory-routes'
import { useFactoryRuns } from '../runs/use-factory-runs'
import { useFactoryDecisions } from '../use-factory-decisions'
import { useFactoryRunNow } from '../use-factory-run-now'
import { useFactoryView } from '../use-factory-view'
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
        <PageHeading
          name={routine.name}
          scheduleLine={factoryJobScheduleLineOf({ job: held, factoryOn })}
        />
        <PageActions
          enabled={routine.enabled}
          switchable={factoryOn}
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
          <View style={styles.missing} accessible>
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
        <DecisionsSection
          items={decisions?.entries ?? []}
          total={decisions?.total ?? 0}
          partial={decisions?.partial ?? null}
          opensFirst
          reload={handleReload}
        />
        {status === null ? null : (
          <StatusCard
            status={status}
            retrying={starting}
            retryLabel="Retry job"
            onRetry={runName}
            onOpenSession={handleOpenSession}
          />
        )}
        <ShippedList
          items={shown.shipped.filter((item) => item.routineId === routineId)}
          since={factory.since}
          partial={factoryJobShippedPartialOf({
            loaded: shown.shipped.length,
            total: shown.shippedTotal,
          })}
        />
        <PageKpis
          kpis={routine.kpis}
          emptyWords={NO_KPI_NOTE}
          onRemove={(key) => void changes.removeKpi({ routineId, key })}
        />
        <RoutineBacklog
          projectId={projectId}
          routineId={routineId}
          listedAbove={decisions?.entries.map(({ number }) => number)}
        />
        <View style={styles.runs}>
          <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
            Recent runs
          </Text>
          <RunList
            runs={history.runs}
            failed={history.failed}
            timeZone={DEVICE_TIME_ZONE}
            onRetry={history.reload}
          />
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
  missing: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(1),
  },
  line: {
    flexShrink: 1,
  },
  runs: {
    gap: space(2),
  },
})
