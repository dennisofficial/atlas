import type { NativeStackNavigationOptions } from 'expo-router'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { ESessionHeaderLayout } from '../../labs/header/session-header-layout'
import type { TBarRoom } from '../../navigation/bar-room'
import { detailsHeaderItemOf } from '../../navigation/details-button'
import { leadingHeaderOptionsOf } from '../../navigation/header-options'
import { titleSlotTrailingInsetOf } from '../../navigation/header-leading'
import { SessionsButton } from '../../navigation/sessions-button'
import { SessionTitle } from '../components/session-title'
import { SessionTitleGlass } from '../components/session-title-glass'
import { nativeSessionHeaderOptionsOf } from './native-session-header-options'
import type { SessionHeader } from './session-header'

const measuredLeadingOptionsOf = ({
  header,
  details,
  onSessionsPress,
  barWidth,
}: {
  header: SessionHeader
  details: TDetailsCardControl
  onSessionsPress: () => void
  barWidth: number
}): NativeStackNavigationOptions => ({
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
})

const HEADER_KEYS_CLEARED: NativeStackNavigationOptions = {
  headerTitle: undefined,
  headerLeft: undefined,
  headerRight: undefined,
  unstable_headerLeftItems: undefined,
  unstable_headerRightItems: undefined,
}

export const sessionHeaderOptionsOf = (
  input: Parameters<typeof layoutOptionsOf>[0],
): NativeStackNavigationOptions => ({ ...HEADER_KEYS_CLEARED, ...layoutOptionsOf(input) })

const layoutOptionsOf = ({
  layout,
  header,
  details,
  onSessionsPress,
  barWidth,
  sideColumn,
  room,
}: {
  layout: ESessionHeaderLayout
  header: SessionHeader
  details: TDetailsCardControl
  onSessionsPress: () => void
  barWidth: number
  sideColumn: boolean
  room: TBarRoom | null
}): NativeStackNavigationOptions => {
  if (layout === ESessionHeaderLayout.Measured && sideColumn)
    return measuredLeadingOptionsOf({ header, details, onSessionsPress, barWidth })
  const sessionsInPill = layout !== ESessionHeaderLayout.Native
  const wantsStretch =
    layout === ESessionHeaderLayout.Stretched || layout === ESessionHeaderLayout.Measured
  const stretched = wantsStretch && room !== null
  const trailingInset =
    stretched && room !== null ? titleSlotTrailingInsetOf({ room, buttons: sideColumn ? 0 : 1 }) : 0
  return nativeSessionHeaderOptionsOf({
    title: header.title,
    renderTitle: () => (
      <SessionTitleGlass
        header={header}
        lead={sessionsInPill ? <SessionsButton onPress={onSessionsPress} /> : undefined}
        stretched={stretched}
        trailingInset={trailingInset}
      />
    ),
    sessions: sessionsInPill ? { kind: 'none' } : { kind: 'item', onPress: onSessionsPress },
    details,
  })
}
