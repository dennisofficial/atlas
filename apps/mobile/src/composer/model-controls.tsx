import {
  SANDBOX_TYPE_DEFAULT_HINT,
  SANDBOX_TYPE_DEFAULT_LABEL,
  sandboxTypeHintOf,
  sandboxTypeLabelOf,
} from '@dltech/atlas-client/settings'
import { ESandboxType } from '@dltech/atlas-core'
import { useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Flame, Zap } from 'lucide-react-native'
import { Pressable, StyleSheet } from 'react-native'

import type { IModelSelection } from './model-options'
import { COMPOSER_TRIGGER_INSET } from '../thread/composer/composer-shape'

export const FastToggle = ({
  selection,
  onToggle,
}: {
  selection: IModelSelection
  onToggle: (fast: boolean) => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Fast"
      accessibilityState={{ checked: selection.fast }}
      onPress={() => onToggle(!selection.fast)}
      style={({ pressed }) => [styles.trigger, pressed ? { backgroundColor: theme.muted } : null]}
    >
      <Zap
        size={14}
        strokeWidth={2}
        color={selection.fast ? theme.foreground : theme.mutedForeground}
        fill={selection.fast ? theme.foreground : 'none'}
      />
    </Pressable>
  )
}

export const SandboxTypeToggle = ({
  type,
  onToggle,
}: {
  type: ESandboxType | undefined
  onToggle: () => void
}) => {
  const theme = useTheme()
  const performance = type === ESandboxType.Performance
  const label = type === undefined ? SANDBOX_TYPE_DEFAULT_LABEL : sandboxTypeLabelOf(type)
  const hint = type === undefined ? SANDBOX_TYPE_DEFAULT_HINT : sandboxTypeHintOf(type)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sandbox type: ${label}`}
      accessibilityHint={hint}
      accessibilityState={{ selected: performance }}
      onPress={onToggle}
      style={({ pressed }) => [styles.trigger, pressed ? { backgroundColor: theme.muted } : null]}
    >
      <Flame
        size={14}
        strokeWidth={2}
        color={performance ? theme.primary : theme.mutedForeground}
        fill={performance ? theme.primary : 'none'}
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  trigger: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    flexDirection: 'row',
    height: 28,
    justifyContent: 'center',
    paddingHorizontal: COMPOSER_TRIGGER_INSET,
  },
})
