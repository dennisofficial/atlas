import {
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Terminal } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import type { EMessageAction } from '../message-actions'
import type { CommandRow } from '../rows'
import { MessageRowFooter } from './message-footer'

const NO_ACTIONS: readonly EMessageAction[] = []

const ignoreAction = () => undefined

const splitOf = (text: string): { name: string; argument: string } => {
  const at = text.indexOf(' ')
  return at === -1
    ? { name: text, argument: '' }
    : { name: text.slice(0, at), argument: text.slice(at) }
}

export const CommandMessage = ({
  command,
  at,
}: {
  command: CommandRow
  at: string | undefined
}) => {
  const theme = useTheme()
  const { name, argument } = splitOf(command.text)
  return (
    <View style={styles.you}>
      <View style={styles.command}>
        <Icon icon={Terminal} color={theme.mutedForeground} size={14} />
        <Text size={ETextRole.Sm} style={styles.commandText}>
          <Text
            size={ETextRole.Sm}
            family={EFontFamily.Mono}
            weight={EFontWeight.Medium}
            tone={ETextTone.Primary}
          >
            {name}
          </Text>
          {argument}
        </Text>
      </View>
      <MessageRowFooter
        at={at}
        align="end"
        actions={NO_ACTIONS}
        copied={false}
        onAction={ignoreAction}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  you: {
    alignItems: 'flex-end',
    gap: space(2),
  },
  command: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(1.5),
  },
  commandText: {
    flexShrink: 1,
  },
})
