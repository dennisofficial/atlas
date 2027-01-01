import {
  factoryShippedPartialOf,
  factoryStatusOf,
  listedFactoryJobsOf,
  nextFactoryRunOf,
} from '@dltech/atlas-client/factory'
import { timeWordsOf } from '@dltech/atlas-client/routines'
import type { FactoryView } from '@dltech/atlas-protocol'
import { router, Stack } from 'expo-router'

import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { DecisionsSection } from '../../routine-parts/decisions-section'
import { handleOpenSession } from '../../routine-parts/open-session'
import { ShippedList } from '../../routine-parts/shipped-list'
import { StaleNotice } from '../../routine-parts/stale-notice'
import { StatusCard } from '../../routine-parts/status-card'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { FactoryJobsSection } from '../factory-jobs-section'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus } from '../factory-page-status'
import { factoryJobRouteOf, factoryRunsRouteOf, factorySettingsRouteOf } from '../factory-routes'
import { FactorySetup } from '../setup/factory-setup'
import { useFactoryDecisions } from '../use-factory-decisions'
import { useFactoryRunNow } from '../use-factory-run-now'
import { useFactoryView } from '../use-factory-view'
import { FactoryBacklog } from './factory-backlog'
import { FactoryHeaderActions } from './factory-header-actions'

export const FactoryProjectScreen = ({ projectId }: { projectId: string }) => {
  const barWidth = useContentWidth()
  const factory = useFactoryView(projectId)
  const { decisions, failed, knownTotal, reload } = useFactoryDecisions({
    client: factory.client,
    projectId,
  })
  const { starting, runNow } = useFactoryRunNow(factory.client)
  const { view, page } = factory
  const on = view?.factory?.enabled === true
  const ready = page === EFactoryPage.Ready && view !== null

  const handleReload = () => {
    factory.reload()
    reload()
  }

  const handleRefresh = () => {
    factory.handleRefresh()
    reload()
  }

  const handleRuns = () => router.push(factoryRunsRouteOf({ projectId }))

  const renderOn = (shown: FactoryView) => {
    const now = Date.now()
    const status = factoryStatusOf({
      jobs: shown.jobs,
      decisionCount: factory.stale ? null : knownTotal,
      shippedCount: shown.shippedTotal,
      now,
      timeZone: DEVICE_TIME_ZONE,
    })
    const next = nextFactoryRunOf(shown.jobs)
    const retried = shown.jobs.find((job) => job.routine.routineId === status?.routineId)
    return (
      <>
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
            nextRunWords={
              next === null
                ? undefined
                : timeWordsOf({ iso: next, now, timeZone: DEVICE_TIME_ZONE })
            }
            onRetry={(routineId) =>
              void runNow({ routineId, name: retried?.routine.name ?? 'the job' })
            }
            onOpenSession={handleOpenSession}
            onViewRuns={handleRuns}
          />
        )}
        <ShippedList
          items={shown.shipped}
          since={factory.since}
          partial={factoryShippedPartialOf({
            shown: shown.shipped.length,
            total: shown.shippedTotal,
          })}
        />
        <FactoryJobsSection
          jobs={listedFactoryJobsOf(shown.jobs)}
          onOpen={(routineId) => router.push(factoryJobRouteOf({ projectId, routineId }))}
        />
        <FactoryBacklog projectId={projectId} jobs={shown.jobs} />
      </>
    )
  }

  return (
    <TabScroll refreshing={factory.refreshing} onRefresh={handleRefresh} avoidsKeyboard>
      <Stack.Screen
        options={pushedHeaderOptionsOf({
          title: view?.projectName ?? 'Factory',
          barWidth,
          buttons: 2,
        })}
      />
      <FactoryHeaderActions
        shown={ready && on}
        onRuns={handleRuns}
        onSettings={() => router.push(factorySettingsRouteOf({ projectId }))}
      />
      <StaleNotice stale={factory.stale || failed} onRetry={handleReload} />
      {ready ? null : <FactoryPageStatus page={page} onRetry={factory.reload} />}
      {ready && on ? renderOn(view) : null}
      {ready && !on ? <FactorySetup view={view} onDismiss={() => router.back()} /> : null}
    </TabScroll>
  )
}
