import { EReturnResult } from '@dltech/atlas-core'
import { space } from '@dltech/atlas-ui/tokens'
import {
  Button,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  ETraceStatus,
  Icon,
  Text,
  Trace,
  TraceLine,
  useTheme,
} from '@dltech/atlas-ui-native'
import { CircleCheck, CircleX } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { useCardOutcome } from '../../browser-return'
import type { SignInRow } from '../rows'
import { signInDurableOutcomeOf } from '../sign-in/outcome'
import { useSignIn } from '../sign-in/use-sign-in'
import { TranscriptMcpMark } from './mcp-icons'

const PendingSignIn = ({
  row,
  opening,
  onSignIn,
}: {
  row: SignInRow
  opening: boolean
  onSignIn: () => void
}) => (
  <View style={styles.pending}>
    <View style={styles.title}>
      <TraceLine
        icon={<TranscriptMcpMark server={row.subject} />}
        title={`${row.title} needs a sign-in`}
      />
    </View>
    <Button
      label="Sign in"
      size={EButtonSize.Sm}
      variant={EButtonVariant.Outline}
      loading={opening}
      onPress={onSignIn}
    />
  </View>
)

const FailedSignIn = ({
  row,
  reason,
  retrying,
  onRetry,
}: {
  row: SignInRow
  reason: string | undefined
  retrying: boolean
  onRetry: () => void
}) => {
  const theme = useTheme()

  return (
    <Trace>
      <TraceLine
        icon={<Icon icon={CircleX} size={16} color={theme.destructive} />}
        title={`Could not sign in to ${row.title}`}
        status={ETraceStatus.Error}
      />
      {reason === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} selectable style={styles.reason}>
          {reason}
        </Text>
      )}
      <View style={styles.retry}>
        <Button
          label="Try again"
          size={EButtonSize.Sm}
          variant={EButtonVariant.Outline}
          loading={retrying}
          onPress={onRetry}
        />
      </View>
    </Trace>
  )
}

export const SignInRowView = ({ row }: { row: SignInRow }) => {
  const theme = useTheme()
  const { begun, opening, handleSignIn } = useSignIn(row)
  const outcome = useCardOutcome({
    key: row.id,
    durable: begun ? undefined : signInDurableOutcomeOf(row),
  })

  if (outcome?.result === EReturnResult.Connected)
    return (
      <Trace>
        <TraceLine
          icon={<Icon icon={CircleCheck} size={16} color={theme.mutedForeground} />}
          title={`Signed in to ${row.title}`}
        />
      </Trace>
    )

  if (outcome?.result === EReturnResult.Failed)
    return (
      <FailedSignIn row={row} reason={outcome.reason} retrying={opening} onRetry={handleSignIn} />
    )

  return (
    <Trace>
      <PendingSignIn row={row} opening={opening} onSignIn={handleSignIn} />
    </Trace>
  )
}

const styles = StyleSheet.create({
  pending: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  title: {
    flexShrink: 1,
  },
  reason: {
    paddingLeft: space(6),
  },
  retry: {
    flexDirection: 'row',
    marginTop: space(1.5),
    paddingLeft: space(6),
  },
})
