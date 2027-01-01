import { EFactoryStatus, type FactoryStatus } from '@dltech/atlas-client/factory'
import {
  Button,
  Card,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Spinner,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Clock,
  History,
  RotateCcw,
} from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

const StatusMark = ({ kind }: { kind: EFactoryStatus }) => {
  const theme = useTheme()
  if (kind === EFactoryStatus.Running) return <Spinner color={theme.primary} size={18} />
  if (kind === EFactoryStatus.Waiting) {
    return <Icon icon={CircleHelp} color={theme.warning} size={20} />
  }
  if (kind === EFactoryStatus.Failed) {
    return <Icon icon={CircleAlert} color={theme.warning} size={20} />
  }
  if (kind === EFactoryStatus.FirstRun) {
    return <Icon icon={Clock} color={theme.mutedForeground} size={20} />
  }
  return <Icon icon={CircleCheck} color={theme.success} size={20} />
}

export const FactoryStatusCard = ({
  status,
  retrying = false,
  nextRunWords,
  onRetryJob,
  onOpenSession,
  onViewRuns,
}: {
  status: FactoryStatus
  retrying?: boolean
  nextRunWords?: string | undefined
  onRetryJob: (routineId: string) => void
  onOpenSession: (sessionId: string) => void
  onViewRuns?: (() => void) | undefined
}) => {
  const { kind, routineId, sessionId } = status
  const failed = kind === EFactoryStatus.Failed
  const quiet = kind === EFactoryStatus.Quiet || kind === EFactoryStatus.FirstRun
  const waiting = kind === EFactoryStatus.Waiting

  return (
    <Card style={styles.card}>
      <View style={styles.heading} accessible accessibilityRole="header">
        <StatusMark kind={kind} />
        <Text size={ETextRole.Base} weight={EFontWeight.Semibold} style={styles.title}>
          {status.title}
        </Text>
      </View>
      <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
        {status.description}
      </Text>
      <View style={styles.actions}>
        {failed && routineId !== null ? (
          <Button
            label="Retry job"
            icon={RotateCcw}
            loading={retrying}
            onPress={() => onRetryJob(routineId)}
          />
        ) : null}
        {quiet || sessionId === null ? null : (
          <Button
            label={failed ? 'View failed run' : 'Open session'}
            icon={History}
            variant={waiting ? EButtonVariant.Default : EButtonVariant.Outline}
            onPress={() => onOpenSession(sessionId)}
          />
        )}
        {quiet && onViewRuns !== undefined ? (
          <Button
            label="View runs"
            icon={History}
            variant={EButtonVariant.Outline}
            onPress={onViewRuns}
          />
        ) : null}
        {kind === EFactoryStatus.Quiet && nextRunWords !== undefined ? (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.next}>
            {`Next run · ${nextRunWords}`}
          </Text>
        ) : null}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space(2),
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  title: {
    flexShrink: 1,
  },
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
    paddingTop: space(1),
  },
  next: {
    flexShrink: 1,
  },
})
