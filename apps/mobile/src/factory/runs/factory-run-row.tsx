import { EFactoryRunState, FACTORY_RUN_WORD, factoryDayTimeOf } from '@dltech/atlas-client/factory'
import {
  CardRow,
  ETextRole,
  ETextTone,
  Icon,
  Spinner,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleDot,
  CircleHelp,
  CircleSlash,
} from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { DEVICE_TIME_ZONE } from '../factory-device-zone'

export type TFactoryRunLine = {
  runId: string
  at: string
  state: EFactoryRunState
  reason: string | null
  sessionId: string | null
  jobName?: string | undefined
}

const RunMark = ({ state }: { state: EFactoryRunState }) => {
  const theme = useTheme()
  if (state === EFactoryRunState.Running) return <Spinner color={theme.primary} size={16} />
  if (state === EFactoryRunState.Waiting) {
    return <Icon icon={CircleHelp} color={theme.warning} size={16} />
  }
  if (state === EFactoryRunState.Failed) {
    return <Icon icon={CircleAlert} color={theme.warning} size={16} />
  }
  if (state === EFactoryRunState.Skipped) {
    return <Icon icon={CircleSlash} color={theme.mutedForeground} size={16} />
  }
  if (state === EFactoryRunState.Started) {
    return <Icon icon={CircleDot} color={theme.mutedForeground} size={16} />
  }
  return <Icon icon={Check} color={theme.success} size={16} />
}

export const FactoryRunRow = ({
  run,
  onOpenSession,
}: {
  run: TFactoryRunLine
  onOpenSession: (sessionId: string) => void
}) => {
  const theme = useTheme()
  const { sessionId, jobName, state } = run
  const when = factoryDayTimeOf({ iso: run.at, now: Date.now(), timeZone: DEVICE_TIME_ZONE })
  const word = FACTORY_RUN_WORD[state]
  const reason =
    state === EFactoryRunState.Failed || state === EFactoryRunState.Skipped ? run.reason : null
  const body = (
    <CardRow>
      <RunMark state={state} />
      <View style={styles.body}>
        <Text size={ETextRole.Sm}>{jobName ?? when}</Text>
        {jobName === undefined ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {when}
          </Text>
        )}
        {reason === null ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {reason}
          </Text>
        )}
      </View>
      <Text
        size={ETextRole.Xs}
        color={state === EFactoryRunState.Waiting ? theme.warning : theme.mutedForeground}
      >
        {word}
      </Text>
      {sessionId === null ? null : (
        <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
      )}
    </CardRow>
  )
  if (sessionId === null) {
    return <View accessible>{body}</View>
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[jobName, word, when, reason]
        .filter((part) => part !== undefined && part !== null)
        .join(', ')}
      accessibilityHint="Opens the session"
      onPress={() => onOpenSession(sessionId)}
    >
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    gap: space(0.5),
  },
})
