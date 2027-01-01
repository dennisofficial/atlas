import { ALL_ROUTINES } from '@dltech/atlas-client/backlog'
import type { FactoryJob } from '@dltech/atlas-protocol'
import { CardList, EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { ADD_ITEM_LABEL, EBacklogScope } from '../../backlog/backlog-empty-copy'
import { BacklogList } from '../../backlog/backlog-list'
import { backlogReorderRouteOf, newBacklogItemRouteOf } from '../../backlog/backlog-routes'
import { useBacklogList } from '../../backlog/use-backlog-list'
import { ChoiceRow } from '../../settings/choice-row'
import { factoryBacklogChoicesOf, factoryBacklogFilterOf } from './factory-backlog-filter'

export const FactoryBacklog = ({
  projectId,
  jobs,
}: {
  projectId: string
  jobs: readonly FactoryJob[]
}) => {
  const [choice, setChoice] = useState(ALL_ROUTINES)
  const filtered = jobs.map(({ routine }) => ({ routineId: routine.routineId, name: routine.name }))
  const filter = factoryBacklogFilterOf({ choice, jobs: filtered })
  const backlog = useBacklogList({ projectId, routineId: filter.routineId })
  const handleAdd = () =>
    router.push(newBacklogItemRouteOf({ projectId, routineId: filter.routineId }))
  const handleShowAll = () => setChoice(ALL_ROUTINES)
  const handleReorder = () => router.push(backlogReorderRouteOf({ projectId, routine: choice }))

  return (
    <View style={styles.backlog}>
      <View style={styles.header}>
        <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
          Backlog
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add backlog item"
          hitSlop={space(3)}
          onPress={handleAdd}
        >
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            {ADD_ITEM_LABEL}
          </Text>
        </Pressable>
      </View>
      <CardList>
        <ChoiceRow
          label="Job"
          value={choice}
          options={factoryBacklogChoicesOf(filtered)}
          onChange={setChoice}
        />
      </CardList>
      <BacklogList
        backlog={backlog}
        scope={filter.routineId === undefined ? EBacklogScope.Project : EBacklogScope.Filtered}
        filterName={filter.name}
        onAdd={handleAdd}
        onShowAll={handleShowAll}
        onReorder={handleReorder}
        hidesDecisions
      />
    </View>
  )
}

const styles = StyleSheet.create({
  backlog: {
    gap: space(3),
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space(1),
  },
})
