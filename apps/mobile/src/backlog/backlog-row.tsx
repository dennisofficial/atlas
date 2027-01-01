import { BACKLOG_STATE_WORD } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { backlogRowMetaOf, STATE_ICON, stateColorOf } from './backlog-row-words'

export const BacklogRow = ({
  item,
  onPress,
}: {
  item: BacklogItemSummary
  onPress: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${BACKLOG_STATE_WORD[item.state]}, item ${item.number}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: theme.accent } : null]}
    >
      <Icon
        icon={STATE_ICON[item.state]}
        color={stateColorOf({ state: item.state, theme })}
        size={18}
      />
      <View style={styles.body}>
        <Text size={ETextRole.Base} numberOfLines={2}>
          {item.title}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={2}>
          {backlogRowMetaOf(item)}
        </Text>
      </View>
      <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    minHeight: 56,
    paddingHorizontal: space(4),
    paddingVertical: space(2.5),
  },
  body: {
    flex: 1,
    gap: space(0.5),
  },
})
