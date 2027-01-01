import { factoryJobNoteOf, headlineKpiOf, isWaitingFactoryJob } from '@dltech/atlas-client/factory'
import { ERoutineRunState, ROUTINE_RUN_WORD } from '@dltech/atlas-client/routines'
import { routineKpiViewOf } from '@dltech/atlas-core'
import type { FactoryJob } from '@dltech/atlas-protocol'
import {
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  KpiTrendLine,
  Separator,
  Text,
  TextSpan,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space, typeScale } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { Fragment } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { DEVICE_TIME_ZONE } from './factory-device-zone'
import { useStackedText } from './factory-stacked-text'

const TREND_WIDTH = space(12)
const TREND_HEIGHT = space(6)

const JobRow = ({ job, onPress }: { job: FactoryJob; onPress: () => void }) => {
  const theme = useTheme()
  const stacked = useStackedText()
  const headline = headlineKpiOf(job)
  const kpi = headline === null ? null : routineKpiViewOf(headline)
  const note = factoryJobNoteOf({ job, now: Date.now(), timeZone: DEVICE_TIME_ZONE })
  const waiting = isWaitingFactoryJob(job) ? ROUTINE_RUN_WORD[ERoutineRunState.Waiting] : undefined
  const verdict = kpi?.isGood === true ? theme.success : theme.destructive
  const tone = kpi === null || kpi.isGood === null ? theme.mutedForeground : verdict
  const reading =
    kpi === null ? null : (
      <View style={styles.reading}>
        <Text size={ETextRole.Base} weight={EFontWeight.Medium} style={styles.number}>
          {kpi.value}
          <TextSpan style={{ color: theme.mutedForeground, fontSize: typeScale.xs.fontSize }}>
            {kpi.suffix}
          </TextSpan>
        </Text>
        <Text size={ETextRole.Xs} style={[styles.number, styles.delta, { color: tone }]}>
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
    )

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[job.routine.name, waiting, note, kpi?.summary]
        .filter((part) => part !== undefined)
        .join('. ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: theme.accent } : null]}
    >
      <View style={styles.copy}>
        <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
          {job.routine.name}
        </Text>
        {waiting === undefined ? null : (
          <Text size={ETextRole.Xs} color={theme.warning}>
            {waiting}
          </Text>
        )}
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {note}
        </Text>
        {stacked ? reading : null}
      </View>
      {stacked ? null : reading}
      <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
    </Pressable>
  )
}

export const FactoryJobsSection = ({
  jobs,
  onOpen,
}: {
  jobs: readonly FactoryJob[]
  onOpen: (routineId: string) => void
}) => {
  if (jobs.length === 0) return null
  const measured = jobs.some((job) => headlineKpiOf(job) !== null)
  return (
    <View>
      <View style={styles.header}>
        <Text size={ETextRole.Sm} weight={EFontWeight.Medium} accessibilityRole="header">
          Jobs
        </Text>
        {measured ? (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.caption}>
            Change from previous reading
          </Text>
        ) : null}
      </View>
      {jobs.map((job, index) => (
        <Fragment key={job.routine.routineId}>
          {index > 0 ? <Separator /> : null}
          <JobRow job={job} onPress={() => onOpen(job.routine.routineId)} />
        </Fragment>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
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
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    minHeight: 56,
    paddingHorizontal: space(1),
    paddingVertical: space(2.5),
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
  reading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  number: {
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  delta: {
    minWidth: space(8),
  },
})
