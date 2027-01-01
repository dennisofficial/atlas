import {
  EFactoryProjectState,
  factoryProjectLineOf,
  factoryProjectStateOf,
  hasFactoryRunOf,
  orderedFactoryProjectsOf,
} from '@dltech/atlas-client/factory'
import type { FactoryListOutput, Routine } from '@dltech/atlas-protocol'
import {
  Card,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { CircleCheck, Factory, FolderPlus } from 'lucide-react-native'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { BacklogEmptyState } from '../../backlog/backlog-empty-state'
import { TabScroll } from '../../layout/tab-scroll'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus, StaleNotice } from '../factory-page-status'
import { FactoryDecisions } from '../factory-decisions'
import { factoryProjectRouteOf } from '../factory-routes'
import { useFactoryClient } from '../use-factory-client'
import { useFactoryResource } from '../use-factory-resource'
import { useFactoryVisit } from '../use-factory-visit'
import { FactoryProjectRows, type TFactoryProjectRow } from './factory-project-rows'
import { factoryRowLabelOf, factoryRowTrailingOf } from './factory-row-words'

const DEVICE_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

type TLoad = FactoryListOutput & { routines: readonly Routine[] }

const rowsOf = ({ projects, routines }: TLoad): TFactoryProjectRow[] => {
  const now = Date.now()
  return orderedFactoryProjectsOf(projects).map((summary) => {
    const line = factoryProjectLineOf({
      summary,
      hasRun: hasFactoryRunOf({ routines, projectId: summary.projectId }),
    })
    const trailing = factoryRowTrailingOf({ summary, now, timeZone: DEVICE_TIME_ZONE })
    return {
      projectId: summary.projectId,
      name: summary.projectName,
      line,
      trailing,
      label: factoryRowLabelOf({ summary, line, trailing }),
      failed:
        factoryProjectStateOf(summary) === EFactoryProjectState.On && summary.failedJobs.length > 0,
    }
  })
}

const handleOpen = (projectId: string) => router.push(factoryProjectRouteOf({ projectId }))

const Intro = () => {
  const theme = useTheme()
  return (
    <Card style={styles.intro}>
      <View style={styles.heading}>
        <Icon icon={Factory} color={theme.mutedForeground} size={20} />
        <Text
          size={ETextRole.Base}
          weight={EFontWeight.Semibold}
          accessibilityRole="header"
          style={styles.headingText}
        >
          No factory yet
        </Text>
      </View>
      <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
        A factory runs small upkeep jobs on a project and opens pull requests for them. Pick a
        project to choose its jobs and a schedule.
      </Text>
    </Card>
  )
}

export const FactoryListScreen = () => {
  const theme = useTheme()
  const client = useFactoryClient()
  const visit = useFactoryVisit('all')
  const load = useMemo(() => {
    if (client === null || visit === null) return null
    return async (): Promise<TLoad> => {
      const [listed, routines] = await Promise.all([
        client.list({ since: visit.since }),
        client.routines.list(),
      ])
      return { ...listed, routines }
    }
  }, [client, visit])
  const factory = useFactoryResource(load)
  const { data, page, reload } = factory

  const renderBody = () => {
    if (page !== EFactoryPage.Ready || data === null) {
      return <FactoryPageStatus page={page} onRetry={reload} />
    }
    if (data.projects.length === 0) {
      return (
        <BacklogEmptyState
          icon={FolderPlus}
          title="No projects yet"
          body="A factory maintains a project. Make a project first."
          action="New project"
          onAction={() => router.push('/new-project')}
        />
      )
    }
    const untouched = data.projects.every(({ factory: held }) => held === null)
    return (
      <>
        {untouched ? <Intro /> : null}
        <FactoryDecisions items={data.decisions} showsProject reload={reload} />
        {untouched || data.decisions.length > 0 ? null : (
          <View style={styles.heading} accessible accessibilityRole="header">
            <Icon icon={CircleCheck} color={theme.success} size={20} />
            <Text size={ETextRole.Base} weight={EFontWeight.Semibold} style={styles.headingText}>
              No decisions waiting
            </Text>
          </View>
        )}
        <View style={styles.projects}>
          <Text
            size={ETextRole.Base}
            weight={EFontWeight.Semibold}
            accessibilityRole="header"
            style={styles.title}
          >
            All projects
          </Text>
          <FactoryProjectRows rows={rowsOf(data)} onOpen={handleOpen} />
        </View>
      </>
    )
  }

  return (
    <TabScroll refreshing={factory.refreshing} onRefresh={factory.handleRefresh} avoidsKeyboard>
      <StaleNotice stale={factory.stale} onRetry={reload} />
      {renderBody()}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  intro: {
    gap: space(2),
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(1),
  },
  headingText: {
    flexShrink: 1,
  },
  projects: {
    gap: space(1),
  },
  title: {
    paddingHorizontal: space(1),
  },
})
