import {
  CardList,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Rule,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { FolderGit2 } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Chevron, Count } from '../sessions/header-parts'

export const RoutineGroupSection = ({
  name,
  count,
  open,
  onToggle,
  children,
}: {
  name: string
  count: number
  open: boolean
  onToggle: () => void
  children: ReactNode
}) => {
  const theme = useTheme()
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${count} ${count === 1 ? 'routine' : 'routines'}`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [
          styles.header,
          pressed ? { backgroundColor: theme.sidebarAccent } : null,
        ]}
      >
        <Icon icon={FolderGit2} color={theme.mutedForeground} size={16} />
        <Text
          size={ETextRole.Sm}
          weight={EFontWeight.Medium}
          tone={ETextTone.Muted}
          numberOfLines={1}
          style={styles.name}
        >
          {name}
        </Text>
        <Rule />
        <Count value={count} />
        <Chevron open={open} color={theme.mutedForeground} size={16} />
      </Pressable>
      {open ? <CardList>{children}</CardList> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    flexDirection: 'row',
    gap: space(1.5),
    minHeight: 28,
    paddingHorizontal: space(1),
  },
  name: {
    flexShrink: 1,
  },
  section: {
    gap: space(2),
  },
})
