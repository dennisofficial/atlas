import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import type { NativeStackNavigationOptions } from 'expo-router'
import { Info, PanelLeft } from 'lucide-react-native'
import { useCallback } from 'react'
import { Platform } from 'react-native'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { useSessionHeaderLayout } from '../../labs/header/use-session-header-layout'
import { sideColumnInsetOf } from '../../layout/posture'
import { useWindowInsets } from '../../layout/side-inset-frame'
import { useContentWidth } from '../../layout/use-content-width'
import { usePosture } from '../../layout/use-posture'
import { useBarRoom } from '../../navigation/use-bar-room'
import { DETAILS_BUTTON_LABEL } from '../../navigation/details-button'
import { paneWidthOf, panelBesidePaneOf } from '../../sessions/drawer-layout'
import { useSessionsDrawer } from '../../sessions/sessions-drawer-state'
import { SessionTitle } from '../components/session-title'
import { sessionHeaderOptionsOf } from './session-header-layouts'
import type { SessionHeader } from './session-header'

export const useSessionHeaderOptions = ({
  header,
  details,
}: {
  header: SessionHeader
  details: TDetailsCardControl
}): NativeStackNavigationOptions => {
  const posture = usePosture()
  const contentWidth = useContentWidth()
  const { open: drawerOpen, setOpen } = useSessionsDrawer()
  const { layout } = useSessionHeaderLayout()
  const sideColumn = sideColumnInsetOf(useWindowInsets()) > 0
  const reportedRoom = useBarRoom()
  const paneWidth = paneWidthOf({
    listLayout: posture.sessionsList,
    width: contentWidth,
    drawerOpen,
  })
  const room = reportedRoom !== null && reportedRoom.barWidth === paneWidth ? reportedRoom : null
  const handleSessionsPress = useCallback(
    () => setOpen(!panelBesidePaneOf({ listLayout: posture.sessionsList, drawerOpen })),
    [drawerOpen, posture.sessionsList, setOpen],
  )
  const renderTitle = () => <SessionTitle header={header} />
  if (Platform.OS === 'ios')
    return sessionHeaderOptionsOf({
      layout,
      header,
      details,
      onSessionsPress: handleSessionsPress,
      barWidth: paneWidth,
      sideColumn,
      room,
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
    headerRight: () => (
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
