import { radius, space, typeScale } from '@dltech/atlas-ui/tokens'
import { Fragment, type ReactNode } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Svg, { Polyline } from 'react-native-svg'

import { Card } from './card'
import { trendPointsOf } from './kpi-trend'
import type { IKpiCardItem } from './markdown/kpi-reading'
import { Separator } from './separator'
import { Text, TextSpan } from './text'
import { EFontWeight, ETextRole, ETextTone } from './text-style'
import { useTheme } from './use-theme'

const TREND_WIDTH = space(16)
const TREND_HEIGHT = space(6)
const TREND_INSET = 2
const CARD_MAX_WIDTH = space(96)

const KpiTrend = ({ trend }: { trend: readonly number[] }) => {
  const theme = useTheme()
  if (trend.length < 2) return null
  return (
    <Svg width={TREND_WIDTH} height={TREND_HEIGHT} accessibilityElementsHidden>
      <Polyline
        points={trendPointsOf({
          trend,
          width: TREND_WIDTH,
          height: TREND_HEIGHT,
          inset: TREND_INSET,
        })}
        fill="none"
        stroke={theme.mutedForeground}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  )
}

const KpiRow = ({ kpi }: { kpi: IKpiCardItem }) => {
  const theme = useTheme()
  const verdict = kpi.isGood === null ? theme.mutedForeground : undefined
  const changeColor = verdict ?? (kpi.isGood === true ? theme.success : theme.destructive)
  return (
    <View accessible accessibilityLabel={kpi.summary} style={styles.row}>
      <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
        {kpi.label}
      </Text>
      <View style={styles.reading}>
        <Text
          size={ETextRole.Xxl}
          weight={EFontWeight.Semibold}
          numberOfLines={1}
          style={styles.value}
        >
          {kpi.value}
          <TextSpan style={{ color: theme.mutedForeground, fontSize: typeScale.sm.fontSize }}>
            {kpi.suffix}
          </TextSpan>
        </Text>
        <View style={styles.trend}>
          <KpiTrend trend={kpi.trend} />
        </View>
      </View>
      <Text size={ETextRole.Xs} numberOfLines={1} style={styles.figures}>
        <TextSpan style={{ color: changeColor }}>{kpi.change}</TextSpan>
        {kpi.target === null ? null : (
          <TextSpan style={{ color: theme.mutedForeground }}>{` · ${kpi.target}`}</TextSpan>
        )}
      </Text>
    </View>
  )
}

const KpiFrame = ({ rows }: { rows: readonly ReactNode[] }) => (
  <Card style={styles.card}>
    {rows.map((row, index) => (
      <Fragment key={index}>
        {index > 0 ? <Separator /> : null}
        {row}
      </Fragment>
    ))}
  </Card>
)

export const KpiCard = ({ kpis }: { kpis: readonly IKpiCardItem[] }) => (
  <KpiFrame rows={kpis.map((kpi, index) => <KpiRow key={index} kpi={kpi} />)} />
)

const PlaceholderLine = ({ role, width, bar }: { role: ETextRole; width: number; bar: number }) => {
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  return (
    <View style={[styles.line, { height: typeScale[role].lineHeight * fontScale }]}>
      <View style={[styles.bar, { backgroundColor: theme.muted, width, height: bar }]} />
    </View>
  )
}

export const KpiCardPlaceholder = ({ count }: { count: number }) => (
  <KpiFrame
    rows={Array.from({ length: count }, (_, index) => (
      <View key={index} style={styles.row}>
        <PlaceholderLine role={ETextRole.Xs} width={space(24)} bar={space(3)} />
        <PlaceholderLine role={ETextRole.Xxl} width={space(16)} bar={space(6)} />
        <PlaceholderLine role={ETextRole.Xs} width={space(32)} bar={space(3)} />
      </View>
    ))}
  />
)

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    gap: 0,
    maxWidth: CARD_MAX_WIDTH,
    padding: 0,
  },
  row: {
    gap: space(1),
    padding: space(3),
  },
  reading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
  },
  value: {
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
    maxWidth: '100%',
  },
  trend: {
    alignItems: 'flex-end',
    flex: 1,
    overflow: 'hidden',
  },
  figures: {
    fontVariant: ['tabular-nums'],
  },
  line: {
    justifyContent: 'center',
  },
  bar: {
    borderRadius: radius(0.6),
  },
})
