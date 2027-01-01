import type { RoutineKpi } from '@dltech/atlas-protocol'
import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { RoutineKpiSection } from '../routines/routine-kpi-section'

export const PageKpis = ({
  kpis,
  emptyWords,
  onRemove,
}: {
  kpis: readonly RoutineKpi[] | undefined
  emptyWords: string
  onRemove: (key: string) => void
}) => {
  if (kpis === undefined) return null
  if (kpis.length > 0) return <RoutineKpiSection kpis={kpis} onRemove={onRemove} />
  return (
    <View style={styles.note}>
      <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
        KPIs
      </Text>
      <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
        {emptyWords}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  note: {
    gap: space(1),
    paddingHorizontal: space(1),
  },
})
