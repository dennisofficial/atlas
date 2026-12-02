import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ScrollView, StyleSheet, View } from 'react-native'

import { type ISelectOption, SelectRows } from '../../settings/select-rows'
import { Section } from '../../settings/settings-parts'
import {
  ESessionHeaderLayout,
  sessionHeaderLayoutOf,
  sessionHeaderLayouts,
} from './session-header-layout'
import { useSessionHeaderLayout } from './use-session-header-layout'

const LABELS: Record<ESessionHeaderLayout, string> = {
  [ESessionHeaderLayout.Native]: 'Native',
  [ESessionHeaderLayout.Inline]: 'Inline',
  [ESessionHeaderLayout.Stretched]: 'Stretched',
  [ESessionHeaderLayout.Measured]: 'Measured',
}

const DETAILS: Record<ESessionHeaderLayout, string> = {
  [ESessionHeaderLayout.Native]: 'Sessions is its own bar button, the pill fits the title.',
  [ESessionHeaderLayout.Inline]: 'Sessions leads a pill that fits the title.',
  [ESessionHeaderLayout.Stretched]: 'Sessions leads a pill that fills the bar.',
  [ESessionHeaderLayout.Measured]: 'The pill is measured against the bar.',
}

const OPTIONS: readonly ISelectOption[] = sessionHeaderLayouts.map((layout) => ({
  value: layout,
  label: LABELS[layout],
  detail: DETAILS[layout],
}))

export const SessionHeaderLayoutLabScreen = () => {
  const theme = useTheme()
  const { layout, setLayout } = useSessionHeaderLayout()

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
          />
        </Section>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          Moving between Measured and the other layouts can need leaving and reopening the session.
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
