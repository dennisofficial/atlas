import type { RoutineFact } from '@dltech/atlas-client/routines'
import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Section } from '../settings/settings-parts'
import { FactRow } from './fact-row'

export const RUN_NOW_NOTE =
  'Run now starts immediately, off schedule, and leaves the next run where it is.'

export const RoutinePromptDetails = ({
  facts,
  prompt,
}: {
  facts: readonly RoutineFact[]
  prompt: string
}) => {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <View style={styles.details}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Prompt and details"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((shown) => !shown)}
        style={styles.toggle}
      >
        <Icon icon={open ? ChevronDown : ChevronRight} color={theme.mutedForeground} size={16} />
        <Text size={ETextRole.Base} weight={EFontWeight.Medium}>
          Prompt and details
        </Text>
      </Pressable>
      {open ? (
        <>
          <Section>
            {facts.map(({ label, value }) => (
              <FactRow key={label} label={label} value={value} />
            ))}
          </Section>
          <Section title="Prompt">
            <View style={styles.promptBox}>
              <Text size={ETextRole.Sm} selectable style={styles.prompt}>
                {prompt}
              </Text>
            </View>
          </Section>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.note}>
            {RUN_NOW_NOTE}
          </Text>
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  details: {
    gap: space(3),
  },
  toggle: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    minHeight: 44,
    paddingHorizontal: space(1),
  },
  promptBox: {
    paddingHorizontal: space(4),
    paddingVertical: space(3),
  },
  prompt: {
    lineHeight: 20,
  },
  note: {
    paddingHorizontal: space(1),
  },
})
