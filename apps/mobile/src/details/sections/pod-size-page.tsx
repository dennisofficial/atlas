import { ETextTone, Icon, useTheme } from '@dltech/atlas-ui-native'
import type { PodShape, PodShapeOption } from '@dltech/atlas-session-details'
import { space } from '@dltech/atlas-ui/tokens'
import { Check } from 'lucide-react-native'
import { View } from 'react-native'

import { useDetailsNavigation } from '../details-navigation'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'

export type TDiskOption = {
  diskGb: number
  current: boolean
  reason: string | undefined
}

export const PodSizePage = ({
  shapes,
  currentShapeKey,
  disks,
  onShape,
  onGrow,
}: {
  shapes: readonly PodShapeOption[]
  currentShapeKey: string
  disks: readonly TDiskOption[]
  onShape: (shape: PodShape) => void
  onGrow: (diskGb: number) => void
}) => {
  const theme = useTheme()
  const { back } = useDetailsNavigation()
  const checkmark = <Icon icon={Check} size={14} color={theme.foreground} />
  return (
    <View style={{ gap: space(5) }}>
      <DetailsSection title="Size">
        {shapes.map((option) => {
          const current = option.key === currentShapeKey
          const handlePress = () => {
            onShape(option.shape)
            back()
          }
          return (
            <DetailsRow
              key={option.key}
              title={option.label}
              meta={option.reason}
              tone={option.disabled ? ETextTone.Muted : ETextTone.Foreground}
              trailing={current ? checkmark : undefined}
              onPress={option.disabled || current ? undefined : handlePress}
            />
          )
        })}
      </DetailsSection>
      {disks.length === 0 ? null : (
        <DetailsSection title="Disk">
          {disks.map((disk) => {
            const disabled = disk.reason !== undefined
            const handlePress = () => {
              onGrow(disk.diskGb)
              back()
            }
            return (
              <DetailsRow
                key={disk.diskGb}
                title={`${disk.diskGb} GB`}
                meta={disk.reason}
                tone={disabled ? ETextTone.Muted : ETextTone.Foreground}
                trailing={disk.current ? checkmark : undefined}
                onPress={disabled || disk.current ? undefined : handlePress}
              />
            )
          })}
        </DetailsSection>
      )}
    </View>
  )
}
