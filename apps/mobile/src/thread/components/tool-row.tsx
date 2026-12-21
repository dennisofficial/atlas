import { ToolCall, useToolCall } from '@dltech/atlas-tool-view/react-native'
import {
  cloudElapsedOf,
  cloudTextOf,
  ECallKind,
  toolViewOf,
  type ToolCall as ToolCallInput,
} from '@dltech/atlas-client/transcript'
import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  EFontFamily,
  ETextRole,
  ETextTone,
  ETraceStatus,
  Icon,
  Text,
  Trace,
  TraceLine,
  useTheme,
  Spinner,
} from '@dltech/atlas-ui-native'
import {
  Bot,
  ChevronRight,
  FilePen,
  FileText,
  Globe,
  ListChecks,
  Search,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react-native'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useMemo } from 'react'

import { TranscriptMcpMark } from './mcp-icons'
import { AgentOpenLink } from './agent-open-link'
import { ChangeBody } from './change-body'
import { changeOf, pathOf } from './change-rows'
import { agentIdOfSpawnCall } from '../session/agent-links'

const OUTPUT_MAX_HEIGHT = 240

const ICON_OF_KIND: Record<ECallKind, typeof FileText> = {
  [ECallKind.Shell]: Terminal,
  [ECallKind.Read]: FileText,
  [ECallKind.Search]: Search,
  [ECallKind.Edit]: FilePen,
  [ECallKind.Web]: Globe,
  [ECallKind.Skill]: Sparkles,
  [ECallKind.Agent]: Bot,
  [ECallKind.Plan]: ListChecks,
  [ECallKind.Other]: Wrench,
}

/** `Paper Get guide` — the server in the foreground, the tool in the trace's muted colour. */
const McpTitle = ({ mcp, failed }: { mcp: { server: string; tool: string }; failed: boolean }) => (
  <>
    <Text size={ETextRole.Sm} tone={failed ? ETextTone.Destructive : ETextTone.Foreground}>
      {mcp.server}
    </Text>
    <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
      {` ${mcp.tool}`}
    </Text>
  </>
)

const ContextChevron = () => {
  const theme = useTheme()
  const call = useToolCall()
  return (
    <View style={call.open ? styles.chevronOpen : styles.chevron}>
      <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
    </View>
  )
}

export const ToolRowView = ({
  call,
  onOpenAgent,
}: {
  call: ToolCallInput
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  const theme = useTheme()
  const view = toolViewOf({ call, cwd: call.cwd ?? '' })
  const text = cloudTextOf(view)
  const { failed, mcp } = view
  const change = useMemo(() => changeOf(call), [call.name, call.input, call.output, call.state])
  const output = call.liveOutput ?? call.modelText
  const hasOutput = change === undefined && output.length > 0
  const Glyph = ICON_OF_KIND[view.kind]
  const elapsed = cloudElapsedOf(view) ?? ''
  const description = elapsed.length > 0 ? elapsed : change === undefined ? text.note : ''
  const status = failed ? ETraceStatus.Error : view.live ? ETraceStatus.Running : undefined
  const agentId = agentIdOfSpawnCall(call)
  const handleOpenAgent =
    agentId === undefined || onOpenAgent === undefined ? undefined : () => onOpenAgent(agentId)
  const icon = view.live ? (
    <Spinner color={theme.mutedForeground} />
  ) : mcp !== undefined ? (
    <TranscriptMcpMark server={mcp.key} />
  ) : (
    <Glyph size={16} color={failed ? theme.destructive : theme.mutedForeground} />
  )
  const title =
    mcp === undefined ? (
      <ToolCall.Target>{text.line}</ToolCall.Target>
    ) : (
      <McpTitle mcp={mcp} failed={failed} />
    )

  return (
    <Trace>
      <ToolCall.Root view={view} defaultOpen={failed && hasOutput}>
        {hasOutput ? (
          <>
            <ToolCall.Trigger hitSlop={{ top: space(3), bottom: space(3) }}>
              <TraceLine
                icon={icon}
                title={title}
                description={description}
                status={status}
                trailing={
                  <View style={styles.trailing}>
                    <ContextChevron />
                  </View>
                }
              />
            </ToolCall.Trigger>
            <ToolCall.Content style={[styles.content, { borderLeftColor: theme.border }]}>
              <ScrollView
                scrollsToTop={false}
                nestedScrollEnabled
                style={[styles.output, { backgroundColor: theme.muted }]}
                contentContainerStyle={styles.outputContent}
              >
                <Text size={ETextRole.Xs} family={EFontFamily.Mono} leading={1.625} selectable>
                  {output}
                </Text>
              </ScrollView>
            </ToolCall.Content>
          </>
        ) : (
          <TraceLine icon={icon} title={title} description={description} status={status} />
        )}
      </ToolCall.Root>
      {change === undefined ? null : (
        <ChangeBody body={change} path={pathOf({ call, cwd: call.cwd ?? '' })} />
      )}
      {handleOpenAgent === undefined ? null : <AgentOpenLink onPress={handleOpenAgent} />}
    </Trace>
  )
}

const styles = StyleSheet.create({
  output: {
    borderRadius: radius(0.8),
    maxHeight: OUTPUT_MAX_HEIGHT,
    paddingHorizontal: space(2),
    paddingVertical: space(2),
  },
  outputContent: {
    flexGrow: 0,
  },
  content: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    gap: space(2),
    marginBottom: space(1),
    marginLeft: space(1.75),
    marginTop: space(2),
    paddingLeft: space(4),
    paddingRight: space(1),
  },
  chevron: {
    transform: [{ rotate: '0deg' }],
  },
  chevronOpen: {
    transform: [{ rotate: '90deg' }],
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
})
