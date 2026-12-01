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

import { DetailsEmpty } from '../primitives/details-empty'

import { shellOutputTextOf } from './background-model'
import { useLiveShell } from './use-live-shells'
import { useShellTail } from './use-shell-tails'

const SHELL_GONE_NOTE = 'This shell is no longer listed.'

const OUTPUT_FILL_ALPHA = 0.08

export const ShellOutputPage = ({ sessionId, shellId }: { sessionId: string; shellId: string }) => {
  const theme = useTheme()
  const live = useLiveShell({ sessionId, shellId })
  const tail = useShellTail({ sessionId, shellId })
  if (live === undefined) return <DetailsEmpty text={SHELL_GONE_NOTE} />
  return (
    <View style={styles.page}>
      <Text selectable size={ETextRole.Xs} family={EFontFamily.Mono} tone={ETextTone.Muted}>
        {live.command}
      </Text>
      <View
        style={[
          styles.output,
          { backgroundColor: withAlpha({ color: theme.foreground, alpha: OUTPUT_FILL_ALPHA }) },
        ]}
      >
        <Text selectable size={ETextRole.Xs} family={EFontFamily.Mono}>
          {shellOutputTextOf(tail ?? live.tail)}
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
