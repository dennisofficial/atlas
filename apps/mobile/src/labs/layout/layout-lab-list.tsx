import { Button, EButtonSize, EButtonVariant, useTheme } from '@dltech/atlas-ui-native'
import * as Clipboard from 'expo-clipboard'
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native'

import { LEGEND } from './layout-geometry'
import type { TLabSection } from './layout-rows'

const NATIVE_NOTE = 'The native probe is iOS only. Only the JS values show here.'

const Legend = ({ color }: { color: string }) => (
  <View style={styles.legend}>
    {LEGEND.map((entry) => (
      <View key={entry.kind} style={styles.legendRow}>
        <View
          style={[
            styles.swatch,
            {
              borderColor: entry.color,
              borderStyle: entry.style === 'dashed' ? 'dashed' : 'solid',
              backgroundColor: entry.style === 'fill' ? entry.color : 'transparent',
            },
          ]}
        />
        <Text style={[styles.text, { color }]}>{entry.name}</Text>
      </View>
    ))}
  </View>
)

export const LayoutLabList = ({
  sections,
  json,
  rightInset,
}: {
  sections: TLabSection[]
  json: string
  rightInset: number
}) => {
  const theme = useTheme()
  const handleCopy = () => void Clipboard.setStringAsync(json)
  return (
    <ScrollView
      scrollsToTop={false}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingRight: 12 + rightInset }]}
    >
      <Legend color={theme.foreground} />
      {Platform.OS === 'ios' ? null : (
        <Text style={[styles.text, { color: theme.foreground }]}>{NATIVE_NOTE}</Text>
      )}
      <Button
        label="Copy as JSON"
        variant={EButtonVariant.Outline}
        size={EButtonSize.Sm}
        onPress={handleCopy}
      />
      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={[styles.title, { color: theme.foreground }]}>{section.title}</Text>
          {section.rows.map((row) => (
            <View key={row.label} style={styles.row}>
              <Text style={[styles.label, { color: theme.foreground }]}>{row.label}</Text>
              <Text style={[styles.value, { color: theme.foreground }]}>{row.value}</Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: 14,
    paddingBottom: 48,
    paddingLeft: 12,
    paddingTop: 12,
  },
  legend: { gap: 4 },
  legendRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  swatch: { borderWidth: 2, height: 12, width: 24 },
  section: { gap: 6 },
  title: { fontFamily: 'Menlo', fontSize: 15, fontWeight: '700' },
  row: { gap: 1 },
  label: { fontFamily: 'Menlo', fontSize: 11, opacity: 0.65 },
  value: { fontFamily: 'Menlo', fontSize: 14, fontWeight: '600' },
  text: { fontFamily: 'Menlo', fontSize: 12 },
})
