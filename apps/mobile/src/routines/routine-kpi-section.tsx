import { routineKpiViewOf } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'
import { EFontWeight, ETextRole, ETextTone, KpiCard, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { confirmDestructive } from '../settings/confirm'
import { RoutineKpiMenu } from './routine-kpi-menu'

export const REMOVE_KPI_MESSAGE =
  'This deletes the KPI and all of its readings. Runs stop recording it.'

export const RoutineKpiSection = ({
  kpis,
  onRemove,
}: {
  kpis: readonly RoutineKpi[] | undefined
  onRemove: (key: string) => void
}) => {
  if (kpis === undefined || kpis.length === 0) return null

  const handleRemove = (kpi: RoutineKpi) =>
    confirmDestructive({
      title: `Remove ${kpi.label}?`,
      message: REMOVE_KPI_MESSAGE,
      confirmLabel: 'Remove',
      onConfirm: () => onRemove(kpi.key),
    })

  const handleAction = (index: number) => {
    const kpi = kpis[index]
    if (kpi === undefined) return null
    return <RoutineKpiMenu label={kpi.label} onRemove={() => handleRemove(kpi)} />
  }

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text size={ETextRole.Base} weight={EFontWeight.Semibold} accessibilityRole="header">
          KPIs
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.caption}>
          Change from previous reading
        </Text>
      </View>
      <View style={styles.rows}>
        <KpiCard variant="rows" kpis={kpis.map(routineKpiViewOf)} actionOf={handleAction} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  section: {
    gap: space(1),
  },
  header: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: space(3),
    justifyContent: 'space-between',
    paddingHorizontal: space(1),
  },
  caption: {
    flexShrink: 1,
    textAlign: 'right',
  },
  rows: {
    paddingHorizontal: space(1),
  },
})
