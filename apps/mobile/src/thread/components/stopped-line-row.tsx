import { RESUME_LABEL, RESUMING_LABEL, STOPPED_LABEL } from '@dltech/atlas-client/session'
import { space } from '@dltech/atlas-ui/tokens'
import {
  Button,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Spinner,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { StyleSheet, View } from 'react-native'

export const StoppedLineView = ({
  pending,
  onResume,
}: {
  pending: boolean
  onResume: (() => void) | undefined
}) => {
  const theme = useTheme()
  return (
    <View style={styles.line}>
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {STOPPED_LABEL}
      </Text>
      {onResume === undefined ? null : (
        <Button
          label={pending ? RESUMING_LABEL : RESUME_LABEL}
          onPress={onResume}
          variant={EButtonVariant.Ghost}
          size={EButtonSize.Sm}
          disabled={pending}
          leading={pending ? <Spinner color={theme.mutedForeground} size={14} /> : undefined}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
})
