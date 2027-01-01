import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Pressable } from 'react-native'

export const StaleNotice = ({ stale, onRetry }: { stale: boolean; onRetry: () => void }) =>
  stale ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Could not refresh. Try again"
      onPress={onRetry}
      hitSlop={space(3)}
    >
      <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
        This page could not be refreshed. Tap to try again.
      </Text>
    </Pressable>
  ) : null
