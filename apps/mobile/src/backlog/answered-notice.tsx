import {
  Button,
  Card,
  EButtonSize,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { CircleCheck, X } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import type { IAnsweredNotice } from './backlog-answer'

export const answeredLineOf = (
  notice: Pick<IAnsweredNotice, 'sessionId' | 'sessionTitle'>,
): string => {
  if (notice.sessionId === null) {
    return 'No session has it yet. The next session that takes the item reads your answer.'
  }
  return notice.sessionTitle === null
    ? 'A session has your answer.'
    : `“${notice.sessionTitle}” has your answer.`
}

export const AnsweredNotice = ({
  notice,
  onOpenSession,
  onDismiss,
}: {
  notice: IAnsweredNotice
  onOpenSession: (sessionId: string) => void
  onDismiss: () => void
}) => {
  const theme = useTheme()
  const { sessionId } = notice
  return (
    <Card style={styles.card}>
      <View style={styles.row} accessibilityLiveRegion="polite">
        <Icon icon={CircleCheck} color={theme.success} size={18} />
        <View style={styles.copy}>
          <Text size={ETextRole.Sm} weight={EFontWeight.Semibold}>
            {`Answered #${notice.number}`}
          </Text>
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            {answeredLineOf(notice)}
          </Text>
        </View>
        <Button
          label="Dismiss"
          icon={X}
          size={EButtonSize.IconSm}
          variant={EButtonVariant.Ghost}
          onPress={onDismiss}
        />
      </View>
      {sessionId === null ? null : (
        <Button
          label="Open that session"
          variant={EButtonVariant.Outline}
          onPress={() => onOpenSession(sessionId)}
        />
      )}
    </Card>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space(3),
  },
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(3),
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
})
