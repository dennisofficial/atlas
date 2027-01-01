import { ToolCall, useToolCall } from '@dltech/atlas-tool-view/react-native'
import { ECallKind, type ToolCall as ToolCallInput } from '@dltech/atlas-client/transcript'
import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  EFontFamily,
  ETextRole,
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
import { memo, useMemo } from 'react'

import { TranscriptMcpMark } from './mcp-icons'
import { useOpenTaskCallIds } from './open-task-calls'
import { AgentOpenLink } from './agent-open-link'
import { ChangeBody } from './change-body'
import { changeOf, pathOf } from './change-rows'
import { CommandTerminal } from './command-terminal'
import { toolRowModelOf } from './tool-row-model'
import { ToolPicture } from './tool-picture'
import { pictureOf } from '../tool-pictures'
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

const ContextChevron = () => {
  const theme = useTheme()
  const call = useToolCall()
  return (
    <View style={call.open ? styles.chevronOpen : styles.chevron}>
      <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
    </View>
  )
}

type ToolRowBodyProps = {
  call: ToolCallInput
  sessionId: string | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
  openTaskCallIds: ReadonlySet<string>
  serverTask: boolean
}

const ToolRowBodyContent = ({
  call,
  sessionId,
  onOpenAgent,
  openTaskCallIds,
  serverTask,
}: ToolRowBodyProps) => {
  const theme = useTheme()
  const change = useMemo(() => changeOf(call), [call.name, call.input, call.output, call.state])
  const picture = pictureOf(call)
  const { view, title, description, output, command, canOpen, startsOpen } = toolRowModelOf({
    call,
    change,
    picture,
    openTaskCallIds,
  })
  const { failed, mcp } = view
  const Glyph = ICON_OF_KIND[view.kind]
  const running = serverTask || (view.live && view.waiting !== true)
  const status = failed ? ETraceStatus.Error : running ? ETraceStatus.Running : undefined
  const agentId = agentIdOfSpawnCall(call)
  const handleOpenAgent =
    agentId === undefined || onOpenAgent === undefined ? undefined : () => onOpenAgent(agentId)
  const icon = running ? (
    <Spinner color={theme.mutedForeground} />
  ) : mcp !== undefined ? (
    <TranscriptMcpMark server={mcp.key} />
  ) : (
    <Glyph size={16} color={failed ? theme.destructive : theme.mutedForeground} />
  )

  return (
    <Trace>
      <ToolCall.Root view={view} defaultOpen={startsOpen}>
        {canOpen ? (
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
            {change !== undefined ? (
              <ToolCall.Content style={styles.change}>
                <ChangeBody body={change} path={pathOf({ call, cwd: call.cwd ?? '' })} />
              </ToolCall.Content>
            ) : picture !== undefined ? (
              <ToolCall.Content style={[styles.content, { borderLeftColor: theme.border }]}>
                <ToolPicture picture={picture} sessionId={sessionId} />
              </ToolCall.Content>
            ) : command !== undefined ? (
              <ToolCall.Content style={[styles.content, { borderLeftColor: theme.border }]}>
                <CommandTerminal view={command} sessionId={sessionId} callId={call.callId} />
              </ToolCall.Content>
            ) : (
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
            )}
          </>
        ) : (
          <TraceLine icon={icon} title={title} description={description} status={status} />
        )}
      </ToolCall.Root>
      {handleOpenAgent === undefined ? null : <AgentOpenLink onPress={handleOpenAgent} />}
    </Trace>
  )
}

const sameToolRow = (prev: ToolRowBodyProps, next: ToolRowBodyProps): boolean =>
  prev.call === next.call &&
  prev.sessionId === next.sessionId &&
  prev.onOpenAgent === next.onOpenAgent &&
  prev.serverTask === next.serverTask

const ToolRowBody = memo(ToolRowBodyContent, sameToolRow)

export const ToolRowView = ({
  call,
  sessionId,
  onOpenAgent,
}: {
  call: ToolCallInput
  sessionId: string | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  const openTaskCallIds = useOpenTaskCallIds()
  const serverTask = call.callId !== undefined && openTaskCallIds.has(call.callId)
  return (
    <ToolRowBody
      call={call}
      sessionId={sessionId}
      onOpenAgent={onOpenAgent}
      openTaskCallIds={openTaskCallIds}
      serverTask={serverTask}
    />
  )
}

const styles = StyleSheet.create({
  output: {
    borderRadius: radius(0.8),
    maxHeight: OUTPUT_MAX_HEIGHT,
    paddingHorizontal: space(2),
    paddingVertical: space(2),
  },
  change: {
    marginTop: space(2),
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
