import type { NativeStackNavigationOptions } from 'expo-router'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { ESessionHeaderLayout } from '../../labs/header/session-header-layout'
import { detailsHeaderItemOf } from '../../navigation/details-button'
import { leadingHeaderOptionsOf } from '../../navigation/header-options'
import { SessionsButton } from '../../navigation/sessions-button'
import { SessionTitle } from '../components/session-title'
import { SessionTitleGlass } from '../components/session-title-glass'
import { nativeSessionHeaderOptionsOf } from './native-session-header-options'
import type { SessionHeader } from './session-header'

export const sessionHeaderOptionsOf = ({
  layout,
  header,
  details,
  onSessionsPress,
  barWidth,
}: {
  layout: ESessionHeaderLayout
  header: SessionHeader
  details: TDetailsCardControl
  onSessionsPress: () => void
  barWidth: number
}): NativeStackNavigationOptions => {
  if (layout === ESessionHeaderLayout.Measured)
    return {
      title: header.title,
      ...leadingHeaderOptionsOf({
        lead: <SessionsButton onPress={onSessionsPress} />,
        title: <SessionTitle header={header} />,
        glassTitle: true,
        titleButtons: 1,
        barWidth,
        safeStart: true,
        fill: true,
      }),
      headerBackVisible: false,
      unstable_headerRightItems: () => [
        detailsHeaderItemOf({ open: details.open, onToggle: details.toggle }),
      ],
    }
  const sessionsInPill = layout !== ESessionHeaderLayout.Native
  return nativeSessionHeaderOptionsOf({
    title: header.title,
    renderTitle: () => (
      <SessionTitleGlass
        header={header}
        lead={sessionsInPill ? <SessionsButton onPress={onSessionsPress} /> : undefined}
        stretched={layout === ESessionHeaderLayout.Stretched}
      />
    ),
    sessions: sessionsInPill ? { kind: 'none' } : { kind: 'item', onPress: onSessionsPress },
    details,
  })
}
