import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

export const SaveFooter = ({
  saving = false,
  onSave,
  onDiscard,
}: {
  saving?: boolean
  onSave: () => void
  onDiscard: () => void
}) => (
  <View style={styles.actions}>
    <Button
      label="Discard"
      variant={EButtonVariant.Ghost}
      size={EButtonSize.Sm}
      disabled={saving}
      onPress={onDiscard}
    />
    <Button
      label="Save"
      size={EButtonSize.Sm}
      disabled={saving}
      loading={saving}
      onPress={onSave}
    />
  </View>
)

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'flex-end',
    padding: space(3),
  },
})
