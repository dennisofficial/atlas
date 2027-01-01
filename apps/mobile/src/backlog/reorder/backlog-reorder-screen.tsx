import {
  Button,
  EButtonSize,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as Haptics from 'expo-haptics'
import { type NativeStackHeaderItem, router, Stack } from 'expo-router'
import { GripVertical } from 'lucide-react-native'
import { useEffect } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSharedValue } from 'react-native-reanimated'

import { DragRow } from '../../projects/reorder/drag-row'
import { positionsOf, REORDER_ROW_HEIGHT } from '../../projects/reorder/reorder-math'
import { StatusRows } from '../../settings/settings-parts'
import { STATE_ICON, stateColorOf } from '../backlog-row-words'
import { reorderCutOffNoteOf } from '../backlog-search'
import { useBacklogOrder } from './use-backlog-order'

export const REORDER_BACKLOG_HINT = 'Touch and hold an item, then drag it. The top item is next.'

const handleDone = () => router.back()

const handleLift = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)

const handleCross = () => void Haptics.selectionAsync().catch(() => undefined)

const doneItems = (): NativeStackHeaderItem[] => [
  { type: 'button', label: 'Done', variant: 'done', onPress: handleDone },
]

export const BacklogReorderScreen = ({
  projectId,
  routine,
}: {
  projectId: string
  routine?: string | undefined
}) => {
  const theme = useTheme()
  const order = useBacklogOrder({ projectId, routine })
  const items = order.items ?? []
  const cutOff = reorderCutOffNoteOf({ hidden: order.hidden, total: order.total })
  const idsKey = items.map((item) => item.number).join(',')
  const positions = useSharedValue<Record<string, number>>({})
  const activeId = useSharedValue<string | null>(null)
  const top = useSharedValue(0)

  useEffect(() => {
    positions.value = positionsOf(idsKey.length === 0 ? [] : idsKey.split(','))
  }, [idsKey, positions])

  const handleDrop = ({ id, to }: { id: string; to: number }) =>
    order.move({ number: Number(id), to })

  return (
    <ScrollView
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
    >
      <Stack.Screen
        options={{
          unstable_headerRightItems: doneItems,
          headerRight:
            Platform.OS === 'ios'
              ? undefined
              : () => <Button label="Done" size={EButtonSize.Sm} onPress={handleDone} />,
        }}
      />
      <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.hint}>
        {REORDER_BACKLOG_HINT}
      </Text>
      {order.failure === null ? null : (
        <Text
          size={ETextRole.Sm}
          tone={ETextTone.Destructive}
          accessibilityLiveRegion="polite"
          style={styles.hint}
        >
          {order.failure}
        </Text>
      )}
      {order.items === null ? (
        <StatusRows
          state={order.state}
          onRetry={order.reload}
          failure="The backlog could not be loaded."
        />
      ) : null}
      {order.items !== null && items.length === 0 ? (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.hint}>
          There are no open items to reorder.
        </Text>
      ) : null}
      <View style={{ height: items.length * REORDER_ROW_HEIGHT }}>
        {items.map((item, index) => (
          <DragRow
            key={item.number}
            id={String(item.number)}
            label={`${item.title}, item ${item.number}`}
            index={index}
            count={items.length}
            drag={{ positions, activeId, top }}
            onLift={handleLift}
            onCross={handleCross}
            onDrop={handleDrop}
          >
            <Icon
              icon={STATE_ICON[item.state]}
              color={stateColorOf({ state: item.state, theme })}
              size={18}
            />
            <Text size={ETextRole.Sm} numberOfLines={2} style={styles.title}>
              {item.title}
            </Text>
            <Icon icon={GripVertical} color={theme.mutedForeground} size={18} />
          </DragRow>
        ))}
      </View>
      {cutOff === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.hint}>
          {cutOff}
        </Text>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    alignSelf: 'center',
    gap: space(3),
    maxWidth: 720,
    padding: space(4),
    width: '100%',
  },
  hint: {
    paddingHorizontal: space(1),
  },
  title: {
    flex: 1,
  },
})
