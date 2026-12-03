import { EFontFamily, ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { type SemanticTheme, space } from '@dltech/atlas-ui/tokens'
import {
  ECheckCountTone,
  type PullRequestEntry,
  pullRequestStatusOf,
} from '@dltech/atlas-session-details'
import { StyleSheet, View } from 'react-native'

const checkColorOf = ({ tone, theme }: { tone: ECheckCountTone; theme: SemanticTheme }) => {
  if (tone === ECheckCountTone.Running) return theme.warning
  if (tone === ECheckCountTone.Passed) return theme.success
  if (tone === ECheckCountTone.Failed) return theme.destructive
  return theme.mutedForeground
}

export const PullRequestStatusLine = ({ entry }: { entry: PullRequestEntry }) => {
  const theme = useTheme()
  const status = pullRequestStatusOf(entry)
  const label = [status.state, status.checksLabel].filter((part) => part !== undefined).join(', ')
  return (
    <View accessible accessibilityLabel={label} style={styles.line}>
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {status.state}
      </Text>
      {status.checks.map((part) => (
        <Text
          key={part.text}
          size={ETextRole.Xs}
          family={EFontFamily.Mono}
          color={checkColorOf({ tone: part.tone, theme })}
        >
          {part.text}
        </Text>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  line: {
    alignItems: 'center',
    columnGap: space(1.5),
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
})
