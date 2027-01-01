import { enabledJobCountOf, timezoneLabelOf, withJobChanged } from '@dltech/atlas-client/factory'
import { CardList, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { CalendarClock } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { FormMessage } from '../../settings/form-message'
import { FactoryCustomJob } from './factory-custom-job'
import { FactorySetupJobRow } from './factory-setup-job-row'
import { FactorySetupShared } from './factory-setup-shared'
import type { TFactorySetup } from './use-factory-setup'

export const FactorySetupForm = ({
  projectId,
  setup,
}: {
  projectId: string
  setup: TFactorySetup
}) => {
  const theme = useTheme()
  const { draft, timezone, blocker, turningOn, conflicts, edit } = setup
  const count = enabledJobCountOf(draft)
  const notice = blocker ?? (count === 0 ? 'All jobs will be paused.' : null)
  return (
    <>
      <View style={styles.jobs}>
        <View style={styles.header}>
          <Text size={ETextRole.Sm} accessibilityRole="header">
            {`Jobs · ${count} on`}
          </Text>
          <View
            style={styles.zone}
            accessible
            accessibilityLabel={`Schedules are in ${timezoneLabelOf(timezone)}`}
          >
            <Icon icon={CalendarClock} color={theme.mutedForeground} size={14} />
            <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.zoneText}>
              {timezoneLabelOf(timezone)}
            </Text>
          </View>
        </View>
        <CardList>
          {draft.jobs.map((job) => (
            <FactorySetupJobRow
              key={job.key}
              job={job}
              heading={timezone}
              conflict={conflicts.jobs.has(job.key)}
              onToggle={(enabled) =>
                edit(withJobChanged({ draft, key: job.key, patch: { enabled } }))
              }
              onSchedule={(cron) => edit(withJobChanged({ draft, key: job.key, patch: { cron } }))}
            />
          ))}
        </CardList>
        <FactoryCustomJob draft={draft} onAdd={edit} />
      </View>
      <FactorySetupShared
        projectId={projectId}
        draft={draft}
        turningOn={turningOn}
        conflicts={conflicts}
        onChange={edit}
      />
      {notice === null ? null : <FormMessage text={notice} />}
    </>
  )
}

const styles = StyleSheet.create({
  jobs: {
    gap: space(2),
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
    justifyContent: 'space-between',
    paddingHorizontal: space(1),
  },
  zone: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(1),
  },
  zoneText: {
    flexShrink: 1,
  },
})
