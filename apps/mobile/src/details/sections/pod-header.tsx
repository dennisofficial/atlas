import { podShapeLabel } from '@dltech/atlas-core'
import {
  type PodShape,
  podPowerBusyOf,
  podPowerLabelOf,
  podStateTextOf,
} from '@dltech/atlas-session-details'
import type { EPodState } from '@dltech/atlas-session-details'
import {
  Button,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Icon,
  Spinner,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight, Play, Square } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

export type TPodFlags = {
  state: EPodState
  starting: boolean
  stopping: boolean
  resizing: boolean
  waiting: boolean
}

export const PodHeader = ({
  flags,
  running,
  shape,
  sizeDisabled,
  sizeMenu,
  onStart,
  onStop,
  onOpenSize,
}: {
  flags: TPodFlags
  running: boolean
  shape: PodShape
  sizeDisabled: boolean
  sizeMenu?: ReactNode
  onStart: () => void
  onStop: () => void
  onOpenSize: () => void
}) => {
  const theme = useTheme()
  const busy = podPowerBusyOf(flags)
  const label = podPowerLabelOf(flags)
  const handlePower = () => {
    if (busy) return
    if (running) onStop()
    else onStart()
  }
  return (
    <View style={styles.header}>
      <View style={styles.power}>
        <Button
          label={label}
          icon={running ? Square : Play}
          variant={EButtonVariant.Outline}
          size={EButtonSize.IconSm}
          loading={busy}
          onPress={handlePower}
        />
        <Text size={ETextRole.Sm} numberOfLines={1} style={styles.state}>
          {podStateTextOf(flags)}
        </Text>
      </View>
      {sizeMenu === undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Pod size, ${podShapeLabel(shape)}`}
          accessibilityState={{ disabled: sizeDisabled }}
          disabled={sizeDisabled}
          hitSlop={8}
          onPress={onOpenSize}
          style={[styles.size, { opacity: sizeDisabled ? 0.5 : 1 }]}
        >
          {flags.resizing ? <Spinner color={theme.mutedForeground} /> : null}
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {podShapeLabel(shape)}
          </Text>
          <Icon icon={ChevronRight} size={14} color={theme.mutedForeground} />
        </Pressable>
      ) : (
        <View style={styles.size}>
          {flags.resizing ? <Spinner color={theme.mutedForeground} /> : null}
          {sizeMenu}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'space-between',
  },
  power: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(2),
  },
  state: {
    flexShrink: 1,
  },
  size: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1),
  },
})
