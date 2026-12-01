import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import type { NativeStackNavigationOptions } from 'expo-router'
import { Info, PanelLeft } from 'lucide-react-native'
import { useCallback } from 'react'
import { Platform } from 'react-native'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { useContentWidth } from '../../layout/use-content-width'
import { usePosture } from '../../layout/use-posture'
import { DETAILS_BUTTON_LABEL, detailsHeaderItemOf } from '../../navigation/details-button'
import { EHeaderLeadingItem, sessionHeaderLeadingOf } from '../../navigation/header-leading'
import { leadingHeaderOptionsOf } from '../../navigation/header-options'
import { SessionsButton } from '../../navigation/sessions-button'
import { paneWidthOf } from '../../sessions/drawer-layout'
import { useSessionsDrawer } from '../../sessions/sessions-drawer-state'
import { SessionTitle } from '../components/session-title'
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
  const handleOpenSessions = useCallback(() => setOpen(true), [setOpen])
  const showsSessions = sessionHeaderLeadingOf({ posture, drawerOpen }).includes(
    EHeaderLeadingItem.Sessions,
  )
  const ios = Platform.OS === 'ios'
  return {
    title: header.title,
    ...leadingHeaderOptionsOf({
      lead: showsSessions ? <SessionsButton onPress={handleOpenSessions} /> : undefined,
      title: <SessionTitle header={header} />,
      glassTitle: true,
      fillsBar: true,
      titleButtons: 1,
      barWidth: paneWidthOf({
        listLayout: posture.sessionsList,
        width: contentWidth,
        drawerOpen,
      }),
    }),
    headerBackVisible: false,
    headerLeft:
      showsSessions && !ios
        ? () => (
            <Button
              label="Sessions"
              icon={PanelLeft}
              variant={EButtonVariant.Ghost}
              size={EButtonSize.IconLg}
              onPress={handleOpenSessions}
            />
          )
        : undefined,
    headerRight: ios
      ? undefined
      : () => (
          <Button
            label={DETAILS_BUTTON_LABEL}
            icon={Info}
            variant={EButtonVariant.Ghost}
            size={EButtonSize.IconLg}
            onPress={details.toggle}
          />
        ),
    unstable_headerRightItems: ios
      ? () => [detailsHeaderItemOf({ open: details.open, onToggle: details.toggle })]
      : undefined,
  }
}
