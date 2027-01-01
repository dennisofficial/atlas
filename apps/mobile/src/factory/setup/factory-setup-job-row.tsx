import {
  factoryJobSwitchLockedOf,
  factoryOtherZoneOf,
  type FactorySetupJob,
  jobScheduleShortOf,
} from '@dltech/atlas-client/factory'
import { DATA_SOURCE_NAMES, missingSourceText } from '@dltech/atlas-core'
import { ETextRole, ETextTone, Icon, Switch, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronDown, ChevronUp } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useStackedText } from '../factory-stacked-text'
import { FactoryConflictNote } from './factory-conflict-note'
import { JobScheduleRows } from './factory-job-schedule-rows'

export const FactorySetupJobRow = ({
  job,
  heading,
  conflict,
  onToggle,
  onSchedule,
}: {
  job: FactorySetupJob
  heading: string
  conflict: boolean
  onToggle: (enabled: boolean) => void
  onSchedule: (cron: string) => void
}) => {
  const theme = useTheme()
  const stacked = useStackedText()
  const [open, setOpen] = useState(false)
  const expanded = open && job.enabled
  const otherZone = factoryOtherZoneOf({ zone: job.timezone, heading })

  return (
    <View>
      <View style={styles.row}>
        <Switch
          accessibilityLabel={job.name}
          accessibilityHint={job.description}
          value={job.enabled}
          disabled={factoryJobSwitchLockedOf(job)}
          onValueChange={onToggle}
        />
        <View style={stacked ? styles.stackedCopy : styles.inlineCopy}>
          <Text
            size={ETextRole.Sm}
            tone={job.missing === null ? ETextTone.Foreground : ETextTone.Muted}
            style={stacked ? null : styles.name}
          >
            {job.name}
          </Text>
          {job.missing === null ? null : (
            <Text
              size={ETextRole.Xs}
              tone={ETextTone.Muted}
              style={stacked ? null : styles.aside}
              accessibilityLabel={missingSourceText({ kind: job.kind, source: job.missing })}
            >
              {`Needs ${DATA_SOURCE_NAMES[job.missing]}`}
            </Text>
          )}
          {job.enabled ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Schedule of ${job.name}, ${jobScheduleShortOf(job.cron)}`}
              accessibilityState={{ expanded }}
              hitSlop={space(3)}
              onPress={() => setOpen((shown) => !shown)}
              style={styles.schedule}
            >
              <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.aside}>
                {jobScheduleShortOf(job.cron)}
              </Text>
              <Icon
                icon={expanded ? ChevronUp : ChevronDown}
                color={theme.mutedForeground}
                size={14}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      {otherZone === null ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.note}>
          {`Runs on ${otherZone}`}
        </Text>
      )}
      {conflict ? <FactoryConflictNote /> : null}
      {expanded ? <JobScheduleRows cron={job.cron} onChange={onSchedule} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    minHeight: 48,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
  },
  inlineCopy: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: space(3),
  },
  stackedCopy: {
    alignItems: 'flex-start',
    flex: 1,
    gap: space(0.5),
  },
  name: {
    flex: 1,
  },
  aside: {
    flexShrink: 1,
    textAlign: 'right',
  },
  schedule: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(1),
    minHeight: 32,
  },
  note: {
    paddingBottom: space(2),
    paddingHorizontal: space(4),
  },
})
