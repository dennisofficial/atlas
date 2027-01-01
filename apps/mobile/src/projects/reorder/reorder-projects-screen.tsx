import { Button, EButtonSize, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as Haptics from 'expo-haptics'
import { type NativeStackHeaderItem, router, Stack } from 'expo-router'
import { useEffect } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSharedValue } from 'react-native-reanimated'

import { StatusRows } from '../../settings/settings-parts'
import { positionsOf, REORDER_ROW_HEIGHT } from './reorder-math'
import { ReorderRow } from './reorder-row'
import { useProjectOrder } from './use-project-order'

const HINT = 'Touch and hold a project, then drag it to a new place.'

const handleDone = () => router.back()

const handleLift = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)

const handleCross = () => void Haptics.selectionAsync().catch(() => undefined)

const doneItems = (): NativeStackHeaderItem[] => [
  { type: 'button', label: 'Done', variant: 'done', onPress: handleDone },
]

export const ReorderProjectsScreen = () => {
  const { projects, state, reload, failure, handleMove } = useProjectOrder()
  const ids = projects.map((project) => project.id)
  const idsKey = ids.join(',')
  const positions = useSharedValue<Record<string, number>>(positionsOf(ids))
  const activeId = useSharedValue<string | null>(null)
  const top = useSharedValue(0)

  useEffect(() => {
    positions.value = positionsOf(idsKey.length === 0 ? [] : idsKey.split(','))
  }, [idsKey, positions])

  const handleDrop = (move: { projectId: string; to: number }) => void handleMove(move)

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
        {HINT}
      </Text>
      {failure === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Destructive} style={styles.hint}>
          {failure}
        </Text>
      )}
      <StatusRows state={state} onRetry={reload} failure="Projects could not be loaded." />
      <View style={{ height: projects.length * REORDER_ROW_HEIGHT }}>
        {projects.map((project, index) => (
          <ReorderRow
            key={project.id}
            project={project}
            index={index}
            count={projects.length}
            drag={{ positions, activeId, top }}
            onLift={handleLift}
            onCross={handleCross}
            onDrop={handleDrop}
          />
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: space(3),
    padding: space(4),
  },
  hint: {
    paddingHorizontal: space(1),
  },
})
