import { ECommandPhase, type CommandView } from '@dltech/atlas-client/transcript'
import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  EFontFamily,
  ETextRole,
  ETextTone,
  Text,
  TextSpan,
  useTheme,
} from '@dltech/atlas-ui-native'
import { ScrollView, StyleSheet } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { TERMINAL_CLIPPED, terminalBodyOf } from './command-terminal-model'
import { useCommandOutput } from './use-command-output'
import { useFollowOutput } from './use-follow-output'

export const TERMINAL_MAX_HEIGHT = 240

const LINE_LEADING = 1.625

export const CommandTerminal = ({
  view,
  sessionId,
  callId,
}: {
  view: CommandView
  sessionId: string | undefined
  callId: string
}) => {
  const theme = useTheme()
  const { api } = useAuth()
  const running = view.phase === ECommandPhase.Running
  const live = useCommandOutput({ api, sessionId, callId, enabled: running })
  const { output, clipped, note, exit } = terminalBodyOf({ view, live })
  const follow = useFollowOutput({ live: running })
  const line = { size: ETextRole.Xs, family: EFontFamily.Mono, leading: LINE_LEADING }

  return (
    <ScrollView
      ref={follow.ref}
      scrollsToTop={false}
      nestedScrollEnabled
      scrollEventThrottle={16}
      style={[styles.terminal, { backgroundColor: theme.muted }]}
      contentContainerStyle={styles.lines}
      onContentSizeChange={follow.handleFollow}
      onLayout={follow.handleFollow}
      onScrollBeginDrag={follow.handleScrollBeginDrag}
      onScrollEndDrag={follow.handleScrollEndDrag}
      onMomentumScrollBegin={follow.handleMomentumScrollBegin}
      onMomentumScrollEnd={follow.handleMomentumScrollEnd}
    >
      <Text {...line} selectable>
        <TextSpan style={{ color: theme.success }}>{'$ '}</TextSpan>
        {view.command}
      </Text>
      {clipped ? (
        <Text {...line} tone={ETextTone.Muted}>
          {TERMINAL_CLIPPED}
        </Text>
      ) : null}
      {output.length > 0 ? (
        <Text {...line} tone={ETextTone.Muted} selectable>
          {output}
        </Text>
      ) : null}
      {note === undefined ? null : (
        <Text {...line} tone={ETextTone.Muted}>
          {note}
        </Text>
      )}
      {exit === undefined ? null : (
        <Text {...line} tone={ETextTone.Destructive} selectable>
          {exit}
        </Text>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  terminal: {
    borderRadius: radius(0.8),
    maxHeight: TERMINAL_MAX_HEIGHT,
  },
  lines: {
    flexGrow: 0,
    paddingHorizontal: space(2),
    paddingVertical: space(2),
  },
})
