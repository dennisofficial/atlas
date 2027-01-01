import { ETextRole, ETextTone, Icon, Separator, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight, FolderGit2 } from 'lucide-react-native'
import { Fragment } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useStackedText } from '../factory-stacked-text'

export type TFactoryProjectRow = {
  projectId: string
  name: string
  line: string
  trailing: string
  label: string
  alerting: boolean
}

const ProjectRow = ({ row, onPress }: { row: TFactoryProjectRow; onPress: () => void }) => {
  const theme = useTheme()
  const stacked = useStackedText()
  const trailing = (
    <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={stacked ? null : styles.trailing}>
      {row.trailing}
    </Text>
  )
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={row.label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: theme.accent } : null]}
    >
      <Icon icon={FolderGit2} color={theme.mutedForeground} size={18} />
      <View style={styles.copy}>
        <Text size={ETextRole.Base}>{row.name}</Text>
        <Text size={ETextRole.Xs} color={row.alerting ? theme.warning : theme.mutedForeground}>
          {row.line}
        </Text>
        {stacked ? trailing : null}
      </View>
      {stacked ? null : trailing}
      <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
    </Pressable>
  )
}

export const FactoryProjectRows = ({
  rows,
  onOpen,
}: {
  rows: readonly TFactoryProjectRow[]
  onOpen: (projectId: string) => void
}) => (
  <View>
    {rows.map((row, index) => (
      <Fragment key={row.projectId}>
        {index > 0 ? <Separator /> : null}
        <ProjectRow row={row} onPress={() => onOpen(row.projectId)} />
      </Fragment>
    ))}
  </View>
)

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    minHeight: 60,
    paddingHorizontal: space(1),
    paddingVertical: space(2.5),
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
  trailing: {
    flexShrink: 0,
    maxWidth: '45%',
    textAlign: 'right',
  },
})
