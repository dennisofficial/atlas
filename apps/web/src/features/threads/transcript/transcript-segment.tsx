'use client'

import { memo } from 'react'

import { AgentMessage } from '@dltech/atlas-ui/ai/message'
import { MessageAttachments } from '@dltech/atlas-ui/ai/message-images'
import { Reasoning } from '@dltech/atlas-ui/ai/reasoning'
import { WorkSummary } from '@dltech/atlas-ui/ai/work-summary'
import {
  eventIdOfEntryKey,
  formatElapsed,
  messageTimeOf,
  spanMsOf,
} from '@dltech/atlas-client/transcript'

import { isSameItem } from '../data/same-item'
import { ETranscriptKind } from '../data/transcript'
import { ESegmentKind, type Segment, type WorkItem as WorkItemData } from '../data/transcript-turns'
import { workStopped } from '../data/work-stopped'
import { useAttachmentSources } from '../data/use-attachment-views'
import { useOptionalThreadPanel } from '../panel/thread-panel-context'
import { CapturedSourcesProvider } from './captured-sources'
import { LiveFileFallbackProvider } from './live-file-fallback'
import { StoppedLine, workResume, type TranscriptResume } from './stopped-line'
import { TranscriptMarkdown } from './transcript-markdown'
import { TranscriptToolPicture } from './transcript-tool-picture'
import { ToolRow } from './transcript-tool-row'

const AGENT_AUTHOR = 'Atlas'

function WorkItemView({
  item,
  onOpenChanges,
}: {
  item: WorkItemData
  onOpenChanges: ((path: string) => void) | null
}) {
  switch (item.kind) {
    case ETranscriptKind.Thought:
      return <Reasoning text={item.text} live={item.streaming || item.heldOpen} />
    case ETranscriptKind.Tools:
      return (
        <>
          {item.calls.map((call) => (
            <ToolRow key={call.id} call={call} onOpenChanges={onOpenChanges} />
          ))}
        </>
      )
  }
}

const WorkItem = memo(
  WorkItemView,
  (previous, next) =>
    isSameItem({ previous: previous.item, next: next.item }) &&
    previous.onOpenChanges === next.onOpenChanges,
)

export function SegmentView({
  segment,
  now,
  onOpenChanges,
  resume,
  hint,
}: {
  segment: Segment
  now: number
  onOpenChanges: ((path: string) => void) | null
  resume: TranscriptResume | null
  hint?: string | undefined
}) {
  const messageId =
    segment.kind === ESegmentKind.Message ? eventIdOfEntryKey(segment.item.id) : null
  const panel = useOptionalThreadPanel()
  const attachments = useAttachmentSources({
    sessionId: panel?.threadId,
    attachments: segment.kind === ESegmentKind.Message ? segment.item.attachments : undefined,
  })
  if (segment.kind === ESegmentKind.Message) {
    const { item } = segment
    const cards = attachments.views.filter(
      (_view, index) => item.attachments?.[index]?.reference !== true,
    )
    return (
      <>
        <AgentMessage
          author={AGENT_AUTHOR}
          {...(item.sender === undefined ? {} : { caption: item.sender })}
          timestamp={messageTimeOf({ at: item.at, now })}
          streaming={item.streaming}
          caret={false}
          copyText={item.text}
        >
          <LiveFileFallbackProvider allow={item.sender === undefined}>
            <CapturedSourcesProvider
              attachments={segment.item.attachments}
              views={attachments.views}
              query={attachments.query}
            >
              <TranscriptMarkdown
                isAnimating={item.streaming}
                repairDiagrams={!item.streaming}
                {...(messageId === null ? {} : { messageId })}
              >
                {item.text}
              </TranscriptMarkdown>
            </CapturedSourcesProvider>
          </LiveFileFallbackProvider>
          <MessageAttachments attachments={cards} />
        </AgentMessage>
        {item.stopped === true ? (
          <StoppedLine resume={item.resume ?? null} action={resume} />
        ) : null}
      </>
    )
  }
  if (segment.kind === ESegmentKind.Images) {
    return (
      <div className="flex flex-col items-start gap-2">
        {segment.images.map((image) => (
          <TranscriptToolPicture key={image.id} {...image} />
        ))}
      </div>
    )
  }
  const duration = formatElapsed(
    spanMsOf({
      startedAt: segment.startedAt,
      endedAt: segment.endedAt,
      now,
      running: segment.running,
    }),
  )
  return (
    <>
      <WorkSummary
        duration={duration}
        running={segment.running}
        summary={segment.summary.actions}
        failures={segment.summary.failures}
        {...(segment.summary.live === null ? {} : { live: segment.summary.live })}
        {...(hint === undefined ? {} : { hint })}
      >
        {segment.items.map((item) => (
          <WorkItem key={item.id} item={item} onOpenChanges={onOpenChanges} />
        ))}
      </WorkSummary>
      {workStopped(segment.items) ? (
        <StoppedLine resume={workResume(segment.items)} action={resume} />
      ) : null}
    </>
  )
}
