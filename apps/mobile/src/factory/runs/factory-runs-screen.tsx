import { Stack } from 'expo-router'

import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { RunList } from '../../routine-parts/run-list'
import { StaleNotice } from '../../routine-parts/stale-notice'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus } from '../factory-page-status'
import { useFactoryView } from '../use-factory-view'
import { useFactoryRuns } from './use-factory-runs'

const RUNS_PER_JOB = 20
const SHOWN_RUNS = 40

export const FactoryRunsScreen = ({ projectId }: { projectId: string }) => {
  const barWidth = useContentWidth()
  const factory = useFactoryView(projectId)
  const { view, page } = factory
  const { runs, failed, reload } = useFactoryRuns({
    client: factory.client,
    jobs: view?.jobs ?? null,
    sessions: factory.sessions,
    perJob: RUNS_PER_JOB,
    limit: SHOWN_RUNS,
  })

  const handleRefresh = () => {
    factory.handleRefresh()
    reload()
  }

  return (
    <TabScroll refreshing={factory.refreshing} onRefresh={handleRefresh}>
      <Stack.Screen options={pushedHeaderOptionsOf({ title: 'Runs', barWidth })} />
      <StaleNotice stale={factory.stale} onRetry={factory.reload} />
      {page === EFactoryPage.Ready && view !== null ? (
        <RunList
          runs={runs}
          failed={failed}
          timeZone={DEVICE_TIME_ZONE}
          showsJob
          onRetry={reload}
        />
      ) : (
        <FactoryPageStatus page={page} onRetry={factory.reload} />
      )}
    </TabScroll>
  )
}
