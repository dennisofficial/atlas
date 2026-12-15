import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import type { NativeStackNavigationOptions } from 'expo-router'
import { Info, PanelLeft } from 'lucide-react-native'
import { useCallback } from 'react'
import { Platform } from 'react-native'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { useContentWidth } from '../../layout/use-content-width'
import { usePosture } from '../../layout/use-posture'
import { DETAILS_BUTTON_LABEL } from '../../navigation/details-button'
import { centredTitleWidthOf } from '../../navigation/header-leading'
import { paneWidthOf, panelBesidePaneOf } from '../../sessions/drawer-layout'
import { useSessionsDrawer } from '../../sessions/sessions-drawer-state'
import { SessionTitle } from '../components/session-title'
import { SessionTitleGlass } from '../components/session-title-glass'
import { nativeSessionHeaderOptionsOf } from './native-session-header-options'
import type { SessionHeader } from './session-header'

export const useSessionHeaderOptions = ({
  header,
  details,
}: {
  header: SessionHeader
  details: TDetailsCardControl | undefined
}): NativeStackNavigationOptions => {
  const posture = usePosture()
  const contentWidth = useContentWidth()
  const { open: drawerOpen, setOpen } = useSessionsDrawer()
  const handleSessionsPress = useCallback(
    () => setOpen(!panelBesidePaneOf({ listLayout: posture.sessionsList, drawerOpen })),
    [drawerOpen, posture.sessionsList, setOpen],
  )
  const renderTitle = () => <SessionTitle header={header} />
  const titleMaxWidth = centredTitleWidthOf({
    barWidth: paneWidthOf({ listLayout: posture.sessionsList, width: contentWidth, drawerOpen }),
    buttonsPerSide: 1,
  })
  if (Platform.OS === 'ios')
    return nativeSessionHeaderOptionsOf({
      title: header.title,
      renderTitle: () => <SessionTitleGlass header={header} maxWidth={titleMaxWidth} />,
      onSessionsPress: handleSessionsPress,
      details,
    })
  return {
    title: header.title,
    headerTitle: renderTitle,
    headerBackVisible: false,
    headerLeft: () => (
      <Button
        label="Sessions"
        icon={PanelLeft}
        variant={EButtonVariant.Ghost}
        size={EButtonSize.IconLg}
        onPress={handleSessionsPress}
      />
    ),
    headerRight: () =>
      details === undefined ? null : (
        <Button
          label={DETAILS_BUTTON_LABEL}
          icon={Info}
          variant={EButtonVariant.Ghost}
          size={EButtonSize.IconLg}
          onPress={details.toggle}
        />
      ),
  }
}
