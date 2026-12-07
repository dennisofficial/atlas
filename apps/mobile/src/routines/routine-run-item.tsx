import { dateAt, ROUTINE_RUN_OUTCOME_WORD } from '@dltech/atlas-client/routines'
import type { RoutineRunRow } from '@dltech/atlas-protocol'
import {
  CardRow,
  EFontFamily,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useIsDark,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { clayWordColorOf } from './routine-state-badge'

const OUTCOME_TONES: Record<RoutineRunRow['outcome'], ETextTone> = {
  started: ETextTone.Primary,
  'skipped-busy': ETextTone.Warning,
  skipped: ETextTone.Warning,
  failed: ETextTone.Destructive,
}

export const RoutineRunItem = ({
  run,
  timeZone,
  onOpenSession,
}: {
  run: RoutineRunRow
  timeZone: string
  onOpenSession: (sessionId: string) => void
}) => {
  const theme = useTheme()
  const dark = useIsDark()
  const word = ROUTINE_RUN_OUTCOME_WORD[run.outcome]
  const at = dateAt({ iso: run.at, timeZone })
  const { sessionId } = run
  const body = (
    <CardRow>
      <View style={styles.body}>
        <View style={styles.headline}>
          <Text
            size={ETextRole.Sm}
            tone={OUTCOME_TONES[run.outcome]}
            color={run.outcome === 'started' ? clayWordColorOf(dark) : undefined}
          >
            {word}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} family={EFontFamily.Mono}>
            {at}
          </Text>
        </View>
        {run.reason === null ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={2}>
            {run.reason}
          </Text>
        )}
      </View>
      {sessionId === null ? null : (
        <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
      )}
    </CardRow>
  )
  if (sessionId === null) return body
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${word}, ${at}, open session`}
      onPress={() => onOpenSession(sessionId)}
    >
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  body: {
    flexShrink: 1,
    gap: space(0.5),
  },
  headline: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space(3),
  },
})
