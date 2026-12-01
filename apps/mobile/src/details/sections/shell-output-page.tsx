import {
  EFontFamily,
  ETextRole,
  ETextTone,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { shellOutputTextOf } from './background-model'
import { useShellTail } from './use-shell-tails'

const OUTPUT_FILL_ALPHA = 0.08

export const ShellOutputPage = ({
  sessionId,
  shellId,
  command,
  initialTail,
}: {
  sessionId: string
  shellId: string
  command: string
  initialTail: string
}) => {
  const theme = useTheme()
  const tail = useShellTail({ sessionId, shellId }) ?? initialTail
  return (
    <View style={styles.page}>
      <Text selectable size={ETextRole.Xs} family={EFontFamily.Mono} tone={ETextTone.Muted}>
        {command}
      </Text>
      <View
        style={[
          styles.output,
          { backgroundColor: withAlpha({ color: theme.foreground, alpha: OUTPUT_FILL_ALPHA }) },
        ]}
      >
        <Text selectable size={ETextRole.Xs} family={EFontFamily.Mono}>
          {shellOutputTextOf(tail)}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    gap: space(3),
  },
  output: {
    borderRadius: radius(0.8),
    padding: space(2.5),
  },
})
