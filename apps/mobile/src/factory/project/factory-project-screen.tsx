import {
  factoryStatusOf,
  factoryTimeWordsOf,
  listedFactoryJobsOf,
  nextFactoryRunOf,
} from '@dltech/atlas-client/factory'
import type { FactoryView } from '@dltech/atlas-protocol'
import { router, Stack } from 'expo-router'

import { useDecisions } from '../../backlog/decisions/use-decisions'
import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { EResourceState } from '../../settings/api-resource-state'
import { FactoryDecisions } from '../factory-decisions'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { FactoryJobsSection } from '../factory-jobs-section'
import { EFactoryPage, knownDecisionCountOf } from '../factory-page-state'
import { FactoryPageStatus, StaleNotice } from '../factory-page-status'
import { factoryJobRouteOf, factoryRunsRouteOf, factorySettingsRouteOf } from '../factory-routes'
import { FactoryShipped } from '../factory-shipped'
import { FactoryStatusCard } from '../factory-status-card'
import { FactorySetup } from '../setup/factory-setup'
import { handleOpenFactorySession, useFactoryRunNow } from '../use-factory-run-now'
import { useFactoryView } from '../use-factory-view'
import { FactoryBacklog } from './factory-backlog'
import { FactoryHeaderActions } from './factory-header-actions'

export const FactoryProjectScreen = ({ projectId }: { projectId: string }) => {
  const barWidth = useContentWidth()
  const factory = useFactoryView(projectId)
  const decisions = useDecisions()
  const { starting, runNow } = useFactoryRunNow(factory.client)
  const { view, page } = factory
  const on = view?.factory?.enabled === true
  const ready = page === EFactoryPage.Ready && view !== null
  const waiting = (decisions.items ?? []).filter((item) => item.projectId === projectId)

  const handleReload = () => {
    factory.reload()
    decisions.reload()
  }

  const handleRefresh = () => {
    factory.handleRefresh()
    decisions.reload()
  }

  const handleRuns = () => router.push(factoryRunsRouteOf({ projectId }))

  const renderOn = (shown: FactoryView) => {
    const now = Date.now()
    const status = factoryStatusOf({
      jobs: shown.jobs,
      decisionCount: knownDecisionCountOf({
        waiting,
        loaded: decisions.items !== null,
        state: decisions.state,
      }),
      shippedCount: shown.shipped.length,
      now,
      timeZone: DEVICE_TIME_ZONE,
    })
    const next = nextFactoryRunOf(shown.jobs)
    const retried = shown.jobs.find((job) => job.routine.routineId === status?.routineId)
    return (
      <>
        <FactoryDecisions items={waiting} opensFirst reload={handleReload} />
        {status === null ? null : (
          <FactoryStatusCard
            status={status}
            retrying={starting}
            nextRunWords={
              next === null
                ? undefined
                : factoryTimeWordsOf({ iso: next, now, timeZone: DEVICE_TIME_ZONE })
            }
            onRetryJob={(routineId) =>
              void runNow({ routineId, name: retried?.routine.name ?? 'the job' })
            }
            onOpenSession={handleOpenFactorySession}
            onViewRuns={handleRuns}
          />
        )}
        <FactoryShipped items={shown.shipped} since={factory.since} />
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
      <StaleNotice
        stale={factory.stale || decisions.state === EResourceState.Failed}
        onRetry={handleReload}
      />
      {ready ? null : <FactoryPageStatus page={page} onRetry={factory.reload} />}
      {ready && on ? renderOn(view) : null}
      {ready && !on ? <FactorySetup view={view} onDismiss={() => router.back()} /> : null}
    </TabScroll>
  )
}
