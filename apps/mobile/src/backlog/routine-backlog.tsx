import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { ADD_ITEM_LABEL, EBacklogScope } from './backlog-empty-copy'
import { BacklogList } from './backlog-list'
import { backlogReorderRouteOf, newBacklogItemRouteOf } from './backlog-routes'
import { useBacklogList } from './use-backlog-list'

export const RoutineBacklog = ({
  projectId,
  routineId,
  hidesDecisions = false,
}: {
  projectId: string
  routineId: string
  hidesDecisions?: boolean
}) => {
  const backlog = useBacklogList({ projectId, routineId })
  const handleAdd = () => router.push(newBacklogItemRouteOf({ projectId, routineId }))
  const handleReorder = () => router.push(backlogReorderRouteOf({ projectId, routine: routineId }))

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
      <BacklogList
        backlog={backlog}
        scope={EBacklogScope.Routine}
        onAdd={handleAdd}
        onReorder={handleReorder}
        hidesDecisions={hidesDecisions}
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
