import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { ADD_ITEM_LABEL, EBacklogScope } from './backlog-empty-copy'
import { BacklogList } from './backlog-list'
import { backlogReorderRouteOf, newBacklogItemRouteOf } from './backlog-routes'
import { type IBacklogList, useBacklogList } from './use-backlog-list'

type TRoutineBacklogProps = {
  projectId: string
  routineId: string
  listedAbove?: readonly number[] | undefined
}

export const RoutineBacklogView = ({
  projectId,
  routineId,
  backlog,
  listedAbove,
}: TRoutineBacklogProps & { backlog: IBacklogList }) => {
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
        {...(listedAbove === undefined ? {} : { listedAbove })}
      />
    </View>
  )
}

export const RoutineBacklog = (props: TRoutineBacklogProps) => {
  const backlog = useBacklogList(props)
  return <RoutineBacklogView {...props} backlog={backlog} />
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
