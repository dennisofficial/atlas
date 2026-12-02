import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { ArrowDown } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

export const ScrollToEndButton = ({
  bottom,
  onPress,
  visible,
}: {
  bottom: number
  onPress: () => void
  visible: boolean
}) => {
  if (!visible) return null
  return (
    <View pointerEvents="box-none" style={[styles.layer, { bottom }]}>
      <Button
        label="Scroll to end"
        variant={EButtonVariant.Secondary}
        size={EButtonSize.IconSm}
        icon={ArrowDown}
        round
        onPress={onPress}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  layer: {
    alignItems: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
  },
})
