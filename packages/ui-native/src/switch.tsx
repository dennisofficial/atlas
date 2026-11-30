import { Switch as NativeSwitch, type SwitchProps } from 'react-native'

import { switchColorsOf } from './switch-colors'
import { useScheme, useTheme } from './use-theme'

export const Switch = ({
  value = false,
  ...props
}: Omit<SwitchProps, 'trackColor' | 'thumbColor' | 'ios_backgroundColor'>) => {
  const theme = useTheme()
  const scheme = useScheme()
  const colors = switchColorsOf({ theme, scheme, value })
  // react-native-web paints the on thumb from activeThumbColor and ignores thumbColor when on
  const webColors = { activeThumbColor: colors.thumb }
  return (
    <NativeSwitch
      {...props}
      {...webColors}
      value={value}
      trackColor={{ true: colors.track.on, false: colors.track.off }}
      ios_backgroundColor={colors.track.off}
      thumbColor={colors.thumb}
    />
  )
}
