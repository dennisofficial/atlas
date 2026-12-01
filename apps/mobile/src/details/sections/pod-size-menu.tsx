import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'

import { EPodSizeTrigger, type TPodSizeMenuProps } from './pod-size-menu-props'

export const PodSizeMenu = ({ trigger, label }: TPodSizeMenuProps) => {
  if (trigger !== EPodSizeTrigger.Chip) return null
  return (
    <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
      {label}
    </Text>
  )
}
