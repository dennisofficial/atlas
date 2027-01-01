import { space, typeScale } from '@dltech/atlas-ui/tokens'
import { Fragment, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { KpiTrendLine } from './kpi-trend-line'
import type { IKpiCardItem } from './markdown/kpi-reading'
import { Separator } from './separator'
import { Text, TextSpan } from './text'
import { EFontWeight, ETextRole } from './text-style'
import { useTheme } from './use-theme'

export type TKpiRowAction = (index: number) => ReactNode

const TREND_WIDTH = space(14)
const TREND_HEIGHT = space(6)
const READING_GAP = space(2.5)
const VALUE_WIDTH = space(8)
const DELTA_WIDTH = space(9)

const KpiRow = ({ kpi, action }: { kpi: IKpiCardItem; action: ReactNode }) => {
  const theme = useTheme()
  const verdict = kpi.isGood === true ? theme.success : theme.destructive
  const tone = kpi.isGood === null ? theme.mutedForeground : verdict
  const hasTrend = kpi.trend.length >= 2
  const aside = { color: theme.mutedForeground, fontSize: typeScale.xs.fontSize }
  return (
    <View style={styles.row}>
      <View accessible accessibilityLabel={kpi.summary} style={styles.reading}>
        <Text size={ETextRole.Sm} style={styles.label}>
          {kpi.label}
          {kpi.target === null ? null : <TextSpan style={aside}>{`  ${kpi.target}`}</TextSpan>}
        </Text>
        <Text size={ETextRole.Base} weight={EFontWeight.Medium} style={styles.value}>
          {kpi.value}
          <TextSpan style={aside}>{kpi.suffix}</TextSpan>
        </Text>
        <Text
          size={ETextRole.Xs}
          style={[styles.delta, !hasTrend && styles.wideDelta, { color: tone }]}
        >
          {kpi.delta ?? kpi.change}
        </Text>
        <KpiTrendLine
          trend={kpi.trend}
          width={TREND_WIDTH}
          height={TREND_HEIGHT}
          color={tone}
          marksLast
        />
      </View>
      {action}
    </View>
  )
}

export const KpiRows = ({
  kpis,
  actionOf,
}: {
  kpis: readonly IKpiCardItem[]
  actionOf?: TKpiRowAction | undefined
}) => (
  <View style={styles.rows}>
    {kpis.map((kpi, index) => (
      <Fragment key={index}>
        {index > 0 ? <Separator /> : null}
        <KpiRow kpi={kpi} action={actionOf?.(index)} />
      </Fragment>
    ))}
  </View>
)

const styles = StyleSheet.create({
  rows: {
    alignSelf: 'stretch',
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: READING_GAP,
    minHeight: 44,
  },
  reading: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: READING_GAP,
    paddingVertical: space(2),
  },
  label: {
    flex: 1,
  },
  value: {
    fontVariant: ['tabular-nums'],
    minWidth: VALUE_WIDTH,
    textAlign: 'right',
  },
  delta: {
    fontVariant: ['tabular-nums'],
    minWidth: DELTA_WIDTH,
    textAlign: 'right',
  },
  wideDelta: {
    minWidth: DELTA_WIDTH + READING_GAP + TREND_WIDTH,
  },
})
