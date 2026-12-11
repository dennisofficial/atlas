import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import type { MessageActionHandlers } from '../message-actions'
import type { SessionNameOf, ThreadRow } from '../rows'
import type { AgentLinks } from '../session/agent-links'
import type { RowResume } from '../stopped-line'
import { ThreadRowView } from './thread-row'

export type RowLayoutEvent = { nativeEvent: { layout: { height: number } } }

export type TranscriptRowProps = {
  row: ThreadRow
  threadId: string | undefined
  sessionId: string | undefined
  agentLinks?: AgentLinks | undefined
  sessionNameOf?: SessionNameOf | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
  messageActions?: MessageActionHandlers | undefined
  resume?: RowResume | undefined
  workHint?: string | undefined
  onRetryWake?: (() => void) | undefined
  onToggleFold: (id: string) => void
  onToggleGroup: (args: { key: string; open: boolean }) => void
  onItemLayout: (args: { id: string; event: RowLayoutEvent }) => void
}

export const TranscriptRow = ({ onItemLayout, ...props }: TranscriptRowProps) => (
  <View style={styles.item} onLayout={(event) => onItemLayout({ id: props.row.id, event })}>
    <ThreadRowView {...props} />
  </View>
)

const styles = StyleSheet.create({
  item: {
    paddingVertical: space(1.5),
  },
})
