import {
  Button,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { LucideIcon } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

export const BacklogEmptyState = ({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: LucideIcon
  title: string
  body?: string | undefined
  action?: string | undefined
  onAction?: (() => void) | undefined
}) => {
  const theme = useTheme()
  return (
    <View style={styles.state}>
      <Icon icon={icon} color={theme.mutedForeground} size={28} />
      <Text size={ETextRole.Base} weight={EFontWeight.Semibold} style={styles.text}>
        {title}
      </Text>
      {body === undefined ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.text}>
          {body}
        </Text>
      )}
      {action === undefined || onAction === undefined ? null : (
        <View style={styles.action}>
          <Button label={action} variant={EButtonVariant.Outline} onPress={onAction} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  state: {
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(8),
  },
  text: {
    textAlign: 'center',
  },
  action: {
    paddingTop: space(2),
  },
})
