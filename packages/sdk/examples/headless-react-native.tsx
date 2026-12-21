import { StyleSheet, Text, View, type TextProps } from 'react-native'

import {
  ToolCall,
  ToolGroup,
  cloudFormatter,
  useToolCalls,
  type ToolDecision,
  type ToolFormatter,
  type ToolView,
} from '@byatlas/agent-sdk/tool-view/react-native'

const formatter: ToolFormatter = {
  ...cloudFormatter,
  state: (view) => (view.failed ? 'Failed' : cloudFormatter.state(view)),
  elapsed: (ms) => `${(ms / 1000).toFixed(1)} s`,
}

const TraceText = ({ style, ...props }: TextProps) => (
  <Text style={[styles.text, style]} {...props} />
)

type ToolCallsProps = {
  messages: readonly unknown[]
  onDecision: (decision: ToolDecision) => void
}

export function ToolCalls({ messages, onDecision }: ToolCallsProps) {
  const views = useToolCalls(messages)
  if (views.length === 0) return null

  return (
    <ToolGroup.Root views={views} formatter={formatter} onDecision={onDecision}>
      <ToolGroup.Summary style={styles.summary} />
      {views.map((view) => (
        <ToolCall.Root key={view.callId} view={view}>
          <ToolCall.Trigger>
            <View style={styles.row}>
              <ToolCall.Title asChild>
                <TraceText style={styles.title} numberOfLines={1} />
              </ToolCall.Title>
              <ToolCall.Target asChild>
                <TraceText style={styles.target} numberOfLines={1} />
              </ToolCall.Target>
              <ToolCall.Stats asChild>
                <TraceText style={styles.stats} />
              </ToolCall.Stats>
              <ToolCall.Elapsed asChild>
                <TraceText style={styles.stats} />
              </ToolCall.Elapsed>
            </View>
          </ToolCall.Trigger>
          <ToolCall.Content>
            <ToolCall.Diff
              renderLine={(line) => (
                <Text style={line.kind === 'added' ? styles.added : styles.line}>{line.text}</Text>
              )}
            />
            <ToolCall.Output excerpt={6} style={styles.output}>
              <Text style={styles.line} numberOfLines={6}>
                {view.detail.lines.slice(-6).join('\n')}
              </Text>
            </ToolCall.Output>
            <ToolCall.Approval style={styles.approval}>
              <Text style={styles.title}>This call needs an answer.</Text>
              <View style={styles.actions}>
                <ToolCall.Approve style={styles.approve}>
                  <Text style={styles.approveText}>Approve</Text>
                </ToolCall.Approve>
                <ToolCall.Deny style={styles.deny}>
                  <Text style={styles.denyText}>Deny</Text>
                </ToolCall.Deny>
              </View>
            </ToolCall.Approval>
          </ToolCall.Content>
        </ToolCall.Root>
      ))}
    </ToolGroup.Root>
  )
}

export function OpenCall({ view }: { view: ToolView }) {
  return (
    <ToolCall.Root view={view} defaultOpen>
      <ToolCall.Trigger>
        <Text>{view.name}</Text>
      </ToolCall.Trigger>
      <ToolCall.Content>
        <ToolCall.Output />
      </ToolCall.Content>
    </ToolCall.Root>
  )
}

export const decide = (decision: ToolDecision): { callId: string; approved: boolean } => ({
  callId: decision.approval.callId,
  approved: decision.approved,
})

const styles = StyleSheet.create({
  summary: { paddingVertical: 8, color: '#737373', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  text: { fontSize: 13 },
  title: { fontWeight: '600' },
  target: { flexShrink: 1, color: '#737373' },
  stats: { marginLeft: 'auto', fontVariant: ['tabular-nums'], color: '#737373' },
  line: { fontFamily: 'Menlo', fontSize: 12 },
  added: { fontFamily: 'Menlo', fontSize: 12, color: '#15803d' },
  output: { backgroundColor: '#f5f5f5', padding: 8 },
  approval: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#d4d4d4', padding: 8, gap: 8 },
  actions: { flexDirection: 'row', gap: 8 },
  approve: {
    backgroundColor: '#171717',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  approveText: { color: '#ffffff' },
  deny: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d4d4d4',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  denyText: { color: '#171717' },
})
