'use client'

import { isTeammateType } from '@dltech/atlas-core'
import { agentMessageCaption, messageTimeOf } from '@dltech/atlas-client/transcript'
import { EAgentDisplay } from '@dltech/atlas-ui/ai/agent-status'
import { AgentMessage } from '@dltech/atlas-ui/ai/message'
import { MessageAttachments } from '@dltech/atlas-ui/ai/message-images'
import { SubagentReports } from '@dltech/atlas-ui/ai/subagent-report'
import { Button } from '@dltech/atlas-ui/components/button'

import type { ReportItem } from '../data/transcript-agents'
import { useAttachmentSources, useAttachmentViews } from '../data/use-attachment-views'
import { useSessionPaneOptional } from '../../sessions/panel/pane-value'
import { useOptionalThreadPanel } from '../panel/thread-panel-context'
import { CapturedSourcesProvider } from './captured-sources'
import { LiveFileFallbackProvider } from './live-file-fallback'
import { TranscriptMarkdown } from './transcript-markdown'

export function ReportNotice({
  item,
  onOpenAgent,
}: {
  item: ReportItem
  onOpenAgent: ((id: string) => void) | null
}) {
  const panel = useOptionalThreadPanel()
  const attachments = useAttachmentViews({
    sessionId: panel?.threadId,
    attachments: item.attachments,
  })
  return (
    <SubagentReports
      reports={[
        {
          id: item.agentId,
          agentType: item.agentType,
          intent: item.intent,
          display: item.failed ? EAgentDisplay.Failed : EAgentDisplay.Done,
          elapsed: item.elapsed,
          report: item.report,
          errorText: item.errorText,
          tail: <MessageAttachments attachments={attachments} />,
        },
      ]}
      onOpen={onOpenAgent ?? undefined}
    />
  )
}

export function ReportMessage({
  item,
  now,
  onOpenAgent,
}: {
  item: ReportItem
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  const text = item.report ?? ''
  const panel = useOptionalThreadPanel()
  const attachments = useAttachmentSources({
    renderSnapshotLinks: useSessionPaneOptional() !== null,
    sessionId: panel?.threadId,
    attachments: item.attachments,
  })
  const cards = attachments.views.filter(
    (_view, index) => item.attachments?.[index]?.reference !== true,
  )
  const handleOpen = () => onOpenAgent?.(item.agentId)
  const canOpen = onOpenAgent !== null && !isTeammateType(item.agentType)
  return (
    <AgentMessage
      author="Atlas"
      caption={agentMessageCaption(item)}
      timestamp={messageTimeOf({ at: item.at, now })}
      copyText={text}
    >
      <div className="flex flex-col items-start gap-2">
        <CapturedSourcesProvider
          attachments={item.attachments}
          views={attachments.views}
          query={attachments.query}
        >
          <LiveFileFallbackProvider allow={false}>
            <TranscriptMarkdown>{text}</TranscriptMarkdown>
          </LiveFileFallbackProvider>
        </CapturedSourcesProvider>
        <MessageAttachments attachments={cards} />
        {canOpen ? (
          <Button variant="ghost" size="xs" onClick={handleOpen}>
            Open in Agents
          </Button>
        ) : null}
      </div>
    </AgentMessage>
  )
}
