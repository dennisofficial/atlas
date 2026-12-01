import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import type { ShellRow } from '@dltech/atlas-plugin-shells/core'
import { Terminal } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { useDetailsNavigation } from '../details-navigation'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { EShellTone, type ShellRowView, shellRowViewOf } from './background-model'
import { ShellOutputPage } from './shell-output-page'

const DOT = 8

const ShellDot = ({ tone }: { tone: EShellTone }) => {
  const theme = useTheme()
  const color = {
    [EShellTone.Running]: theme.success,
    [EShellTone.AwaitingInput]: theme.warning,
    [EShellTone.Failed]: theme.destructive,
    [EShellTone.Settled]: theme.mutedForeground,
  }[tone]
  return <View style={[styles.dot, { backgroundColor: color }]} />
}

export const BackgroundSection = ({
  sessionId,
  rows,
  tails,
}: {
  sessionId: string
  rows: readonly ShellRow[]
  tails: Readonly<Record<string, string>>
}) => {
  const navigation = useDetailsNavigation()
  if (rows.length === 0) return null
  const handleOpen = (view: ShellRowView) =>
    navigation.push({
      title: view.name,
      render: () => (
        <ShellOutputPage
          sessionId={sessionId}
          shellId={view.shellId}
          command={view.command}
          initialTail={view.tail}
        />
      ),
    })
  return (
    <DetailsSection
      title="Background"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {rows.length}
        </Text>
      }
    >
      <FoldedRows
        rows={rows.map((row) => shellRowViewOf({ row, tails }))}
        rowKey={(view) => view.key}
        render={(view) => (
          <DetailsRow
            icon={Terminal}
            title={view.name}
            {...(view.meta === undefined ? {} : { meta: view.meta })}
            trailing={<ShellDot tone={view.tone} />}
            onPress={() => handleOpen(view)}
          />
        )}
      />
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: DOT / 2,
    height: DOT,
    width: DOT,
  },
})
