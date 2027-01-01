import { Button, EButtonVariant } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Play } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

export const PageActions = ({
  enabled,
  switchable,
  starting,
  switching,
  locked,
  onEdit,
  onRunNow,
  onToggle,
}: {
  enabled: boolean
  switchable: boolean
  starting: boolean
  switching: boolean
  locked: boolean
  onEdit: () => void
  onRunNow: () => void
  onToggle: () => void
}) => (
  <View style={styles.actions}>
    <Button label="Edit" variant={EButtonVariant.Outline} onPress={onEdit} />
    <Button
      label="Run now"
      icon={Play}
      variant={EButtonVariant.Outline}
      loading={starting}
      onPress={onRunNow}
    />
    {switchable ? (
      <Button
        label={enabled ? 'Pause' : 'Resume'}
        variant={EButtonVariant.Ghost}
        loading={switching}
        disabled={locked}
        onPress={onToggle}
      />
    ) : null}
  </View>
)

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
  },
})
