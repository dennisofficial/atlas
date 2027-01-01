import { EStatusKind, type PageStatus } from '@dltech/atlas-client/routines'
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
  CirclePause,
  Clock,
  History,
  Pencil,
  Play,
  RotateCcw,
} from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

const StatusMark = ({ kind }: { kind: EStatusKind }) => {
  const theme = useTheme()
  if (kind === EStatusKind.Running) return <Spinner color={theme.primary} size={18} />
  if (kind === EStatusKind.Waiting) {
    return <Icon icon={CircleHelp} color={theme.warning} size={20} />
  }
  if (kind === EStatusKind.Failed) {
    return <Icon icon={CircleAlert} color={theme.warning} size={20} />
  }
  if (kind === EStatusKind.FirstRun) {
    return <Icon icon={Clock} color={theme.mutedForeground} size={20} />
  }
  if (kind === EStatusKind.Paused) {
    return <Icon icon={CirclePause} color={theme.mutedForeground} size={20} />
  }
  return <Icon icon={CircleCheck} color={theme.success} size={20} />
}

export const StatusCard = ({
  status,
  retrying = false,
  retryLabel,
  nextRunWords,
  onRetry,
  onOpenSession,
  onViewRuns,
  onResume,
  onEdit,
}: {
  status: PageStatus
  retrying?: boolean
  retryLabel: string
  nextRunWords?: string | undefined
  onRetry: (routineId: string) => void
  onOpenSession: (sessionId: string) => void
  onViewRuns?: (() => void) | undefined
  onResume?: (() => void) | undefined
  onEdit?: (() => void) | undefined
}) => {
  const { kind, routineId, sessionId } = status
  const failed = kind === EStatusKind.Failed
  const quiet = kind === EStatusKind.Quiet || kind === EStatusKind.FirstRun
  const waiting = kind === EStatusKind.Waiting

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
            label={retryLabel}
            icon={RotateCcw}
            loading={retrying}
            onPress={() => onRetry(routineId)}
          />
        ) : null}
        {kind === EStatusKind.Paused && onResume !== undefined ? (
          <Button label="Resume" icon={Play} variant={EButtonVariant.Outline} onPress={onResume} />
        ) : null}
        {kind === EStatusKind.Finished && onEdit !== undefined ? (
          <Button
            label="Edit schedule"
            icon={Pencil}
            variant={EButtonVariant.Outline}
            onPress={onEdit}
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
        {kind === EStatusKind.Quiet && nextRunWords !== undefined ? (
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
