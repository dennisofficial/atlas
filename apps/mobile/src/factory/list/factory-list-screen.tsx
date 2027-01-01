import { factoryOldestDecisionsWordsOf } from '@dltech/atlas-client/factory'
import type { FactoryListOutput, Routine, SessionSummary } from '@dltech/atlas-protocol'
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

import { useAuth } from '../../auth/auth-provider'
import { BacklogEmptyState } from '../../backlog/backlog-empty-state'
import { TabScroll } from '../../layout/tab-scroll'
import { useRoutineRunWatch } from '../../routines/use-routine-run-watch'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus, StaleNotice } from '../factory-page-status'
import { FactoryDecisions } from '../factory-decisions'
import { factoryProjectRouteOf } from '../factory-routes'
import { useFactoryClient } from '../use-factory-client'
import { useFactoryResource } from '../use-factory-resource'
import { useFactoryVisit } from '../use-factory-visit'
import { factoryProjectRowsOf } from './factory-list-rows'
import { FactoryProjectRows } from './factory-project-rows'

type TLoad = FactoryListOutput & { routines: readonly Routine[] }

const NO_SESSIONS: readonly SessionSummary[] = []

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
  const { api } = useAuth()
  const live = useRoutineRunWatch({ api, routines: data?.routines ?? null })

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
    const partial = factoryOldestDecisionsWordsOf({
      shown: data.decisions.length,
      total: data.decisionsTotal,
    })
    return (
      <>
        {untouched ? <Intro /> : null}
        <FactoryDecisions
          items={data.decisions}
          total={data.decisionsTotal}
          showsProject
          reload={reload}
        />
        {partial === null ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.title}>
            {partial}
          </Text>
        )}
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
          <FactoryProjectRows
            rows={factoryProjectRowsOf({
              projects: data.projects,
              routines: data.routines,
              sessions: live ?? NO_SESSIONS,
              now: Date.now(),
              timeZone: DEVICE_TIME_ZONE,
            })}
            onOpen={handleOpen}
          />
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
