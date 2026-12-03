import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ScrollView, StyleSheet, View } from 'react-native'

import type { TBarRoom } from '../../navigation/bar-room'
import { fittedTitleWidthOf } from '../../navigation/header-leading'
import { useBarRoom } from '../../navigation/use-bar-room'
import { type ISelectOption, SelectRows } from '../../settings/select-rows'
import { Row, Section } from '../../settings/settings-parts'
import {
  ESessionHeaderLayout,
  sessionHeaderLayoutOf,
  sessionHeaderLayouts,
} from './session-header-layout'
import type { TSessionPillFrame } from './session-pill-frame'
import { useSessionPillFrame } from './session-pill-frame-probe'
import { useSessionHeaderLayout } from './use-session-header-layout'

const LABELS: Record<ESessionHeaderLayout, string> = {
  [ESessionHeaderLayout.Native]: 'Native',
  [ESessionHeaderLayout.Inline]: 'Inline',
  [ESessionHeaderLayout.Stretched]: 'Stretched',
  [ESessionHeaderLayout.Measured]: 'Measured',
}

const DETAILS: Record<ESessionHeaderLayout, string> = {
  [ESessionHeaderLayout.Native]:
    "Centred in UIKit's title slot, with Sessions as its own button, so it can sit under the status cluster.",
  [ESessionHeaderLayout.Inline]:
    "Centred in UIKit's title slot, with Sessions inside the pill, so it can sit under the status cluster.",
  [ESessionHeaderLayout.Stretched]:
    "UIKit's title slot, stretched across the bar and inset from the reported room, so it ends before Details and the status cluster.",
  [ESessionHeaderLayout.Measured]:
    'Folded or landscape: a leading pill sized from the reported room. Open portrait: a stretched pill inset to end before Details and the status cluster.',
}

const OPTIONS: readonly ISelectOption[] = sessionHeaderLayouts.map((layout) => ({
  value: layout,
  label: LABELS[layout],
  detail: DETAILS[layout],
}))

const ROOM_NOTE =
  'Every header that reports updates these numbers, this screen included, so they show the bar the last header sat in. A trailing occlusion of 0 means the bar did not report the status cluster.'

const RoomRows = ({ room }: { room: TBarRoom | null }) => {
  if (room === null)
    return (
      <Section title="Last reported bar room">
        <Row label="bar room" value="no bar has reported yet" />
      </Section>
    )
  return (
    <Section title="Last reported bar room">
      <Row label="bar width" value={String(room.barWidth)} mono />
      <Row label="leading margin" value={String(room.leading)} mono />
      <Row label="trailing margin" value={String(room.trailing)} mono />
      <Row label="safe leading" value={String(room.safeLeading)} mono />
      <Row label="safe trailing" value={String(room.safeTrailing)} mono />
      <Row label="occluded leading" value={String(room.occludedLeading)} mono />
      <Row label="occluded trailing" value={String(room.occludedTrailing)} mono />
      <Row
        label="measured pill width"
        value={String(fittedTitleWidthOf({ room, buttons: 1 }))}
        mono
      />
    </Section>
  )
}

const PILL_NOTE =
  'Where the last title-slot session pill landed on screen. The folded leading pill does not report. Open a session unfolded, then come back.'

const PillRows = ({ frame, room }: { frame: TSessionPillFrame | null; room: TBarRoom | null }) => {
  if (frame === null)
    return (
      <Section title="Session pill on screen">
        <Row label="pill" value="no pill has reported yet" />
      </Section>
    )
  return (
    <Section title="Session pill on screen">
      <Row label="left edge" value={String(frame.left)} mono />
      <Row label="right edge" value={String(frame.right)} mono />
      <Row label="width" value={String(frame.width)} mono />
      {room === null ? null : (
        <Row label="gap to bar end" value={String(room.barWidth - frame.right)} mono />
      )}
    </Section>
  )
}

export const SessionHeaderLayoutLabScreen = () => {
  const theme = useTheme()
  const { layout, setLayout } = useSessionHeaderLayout()
  const room = useBarRoom()
  const frame = useSessionPillFrame()

  const handleChange = (value: string) => setLayout(sessionHeaderLayoutOf(value))

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        scrollsToTop={false}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        <Section title="Session header">
          <SelectRows
            label="Session header"
            value={layout}
            options={OPTIONS}
            onChange={handleChange}
            stacked
          />
        </Section>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          Moving between Measured and the other layouts can need leaving and reopening the session.
        </Text>
        <RoomRows room={room} />
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {ROOM_NOTE}
        </Text>
        <PillRows frame={frame} room={room} />
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {PILL_NOTE}
        </Text>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: space(4),
    padding: space(4),
  },
  screen: {
    flex: 1,
  },
})
