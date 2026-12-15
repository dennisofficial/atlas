import {
  Button,
  EButtonSize,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Spinner,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { ESummaryState } from './use-resolved-session-summary'

export const RESOLVING_NOTICE = 'Looking for this session.'
export const MISSING_NOTICE = 'This session could not be found.'

export const unresolvedNoticeOf = (state: ESummaryState): string =>
  state === ESummaryState.Resolving ? RESOLVING_NOTICE : MISSING_NOTICE

export const UnresolvedSessionBanner = ({
  state,
  top,
  onRetry,
}: {
  state: ESummaryState
  top: number
  onRetry: () => void
}) => {
  const theme = useTheme()
  const resolving = state === ESummaryState.Resolving
  return (
    <View style={[styles.frame, { paddingTop: top }]}>
      <View
        accessibilityRole="summary"
        accessibilityLabel={unresolvedNoticeOf(state)}
        style={[
          styles.card,
          {
            backgroundColor: theme.card,
            borderColor: withAlpha({ color: theme.foreground, alpha: 0.1 }),
          },
        ]}
      >
        <View style={styles.copy}>
          <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
            {unresolvedNoticeOf(state)}
          </Text>
          {resolving ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              Nothing is started and nothing is sent until it is found.
            </Text>
          )}
        </View>
        {resolving ? (
          <Spinner color={theme.mutedForeground} size={16} />
        ) : (
          <Button
            label="Try again"
            size={EButtonSize.Sm}
            variant={EButtonVariant.Outline}
            onPress={onRetry}
          />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    paddingBottom: space(2),
    paddingHorizontal: space(3),
  },
  card: {
    alignItems: 'center',
    borderRadius: radius(1.4),
    borderWidth: 1,
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(2.5),
    paddingVertical: space(1.5),
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
})
