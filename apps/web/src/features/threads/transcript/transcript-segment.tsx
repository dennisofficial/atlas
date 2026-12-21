'use client'

import { memo, useMemo, useRef } from 'react'

import { AgentMessage } from '@dltech/atlas-ui/ai/message'
import { BrowserCard, EBrowserActionState } from '@dltech/atlas-ui/ai/browser-card'
import { EReadAloudState } from '@dltech/atlas-ui/ai/read-aloud-action'
import { ESpeechClip } from '@dltech/atlas-core'
import { MessageAttachments } from '@dltech/atlas-ui/ai/message-images'
import { Reasoning } from '@dltech/atlas-ui/ai/reasoning'
import { workSummaryTitle } from '@dltech/atlas-ui/ai/work-summary'
import {
  type BrowserActionRow,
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
import { useSessionPaneOptional } from '../../sessions/panel/pane-value'
import { useOptionalThreadPanel } from '../panel/thread-panel-context'
import { CapturedSourcesProvider } from './captured-sources'
import { revealSentenceOf, useChatHandle } from './chat-handle-context'
import { LiveFileFallbackProvider } from './live-file-fallback'
import { StoppedLine, workResume, type TranscriptResume } from './stopped-line'
import { speechPluginsOf } from '../speech/speech-plugins'
import { useSpeechPlayerOptional } from '../speech/speech-player-provider'
import { useSpeechHighlight } from '../speech/use-speech-highlight'
import { TranscriptMarkdown } from './transcript-markdown'
import { TranscriptToolPicture } from './transcript-tool-picture'
import { ToolRow } from './transcript-tool-row'
import { cloudCardFormatter, ToolGroupCard } from '@dltech/atlas-tool-cards'
import { viewOfItem } from '../data/transcript-tools'

const AGENT_AUTHOR = 'Atlas'

const browserStateOf = (row: BrowserActionRow): EBrowserActionState => {
  if (row.failed) return EBrowserActionState.Failed
  if (row.running) return EBrowserActionState.Running
  if (row.pending) return EBrowserActionState.Pending
  return EBrowserActionState.Done
}

type ReadAloudControl = { state: EReadAloudState; onToggle: () => void }

function readAloudOf(args: {
  open: boolean
  speech: ReturnType<typeof useSpeechPlayerOptional>
  messageId: string
  markdown: string
}): ReadAloudControl | undefined {
  const { open, speech, messageId, markdown } = args
  if (speech === null || !speech.available) return undefined
  if (!open) {
    return { state: EReadAloudState.Idle, onToggle: () => speech.open({ messageId, markdown }) }
  }
  const { state } = speech
  if (state.playing) return { state: EReadAloudState.Playing, onToggle: speech.toggle }
  const loading = state.clips[state.index] === ESpeechClip.Loading
  return {
    state: loading ? EReadAloudState.Loading : EReadAloudState.Paused,
    onToggle: speech.toggle,
  }
}

function readAloudPropsOf(args: {
  open: boolean
  speech: ReturnType<typeof useSpeechPlayerOptional>
  messageId: string | null
  streaming: boolean
  markdown: string
}): { readAloud?: ReadAloudControl } {
  if (args.streaming || args.messageId === null) return {}
  const control = readAloudOf({
    open: args.open,
    speech: args.speech,
    messageId: args.messageId,
    markdown: args.markdown,
  })
  return control === undefined ? {} : { readAloud: control }
}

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
  workStartsCollapsed,
}: {
  segment: Segment
  now: number
  onOpenChanges: ((path: string) => void) | null
  resume: TranscriptResume | null
  hint?: string | undefined
  workStartsCollapsed?: boolean | undefined
}) {
  const messageId =
    segment.kind === ESegmentKind.Message ? eventIdOfEntryKey(segment.item.id) : null
  const panel = useOptionalThreadPanel()
  const speech = useSpeechPlayerOptional()
  const open = speech !== null && messageId !== null && speech.state.messageId === messageId
  const markdownRoot = useRef<HTMLDivElement | null>(null)
  const chatHandle = useChatHandle()
  const reveal = useMemo(() => revealSentenceOf(chatHandle), [chatHandle])
  useSpeechHighlight({ root: markdownRoot, scope: open ? speech : null, reveal })
  const attachments = useAttachmentSources({
    renderSnapshotLinks: useSessionPaneOptional() !== null,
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
          {...readAloudPropsOf({
            open,
            speech,
            messageId,
            streaming: item.streaming,
            markdown: item.text,
          })}
        >
          <LiveFileFallbackProvider allow={item.sender === undefined}>
            <CapturedSourcesProvider
              attachments={segment.item.attachments}
              views={attachments.views}
              query={attachments.query}
            >
              <div ref={markdownRoot}>
                <TranscriptMarkdown
                  isAnimating={item.streaming}
                  repairDiagrams={!item.streaming}
                  {...speechPluginsOf({ streaming: item.streaming })}
                  {...(messageId === null ? {} : { messageId })}
                >
                  {item.text}
                </TranscriptMarkdown>
              </div>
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
  if (segment.kind === ESegmentKind.Browser) {
    return (
      <BrowserCard
        title={segment.item.group.title}
        open={segment.open}
        actions={segment.item.group.actions.map((action) => ({
          id: action.callId,
          label: action.label,
          state: browserStateOf(action),
        }))}
      />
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
  const views = segment.items.flatMap((item) =>
    item.kind === ETranscriptKind.Tools
      ? item.calls.map((call) => call.view ?? viewOfItem(call))
      : [],
  )
  return (
    <>
      <ToolGroupCard
        views={views}
        formatter={cloudCardFormatter}
        title={workSummaryTitle({ duration, running: segment.running })}
        duration={duration}
        running={segment.running}
        summary={segment.summary.actions}
        failures={segment.summary.failures}
        {...(segment.summary.live === null ? {} : { live: segment.summary.live })}
        {...(hint === undefined ? {} : { hint })}
        {...(workStartsCollapsed === true ? { defaultOpen: false } : {})}
      >
        {segment.items.map((item) => (
          <WorkItem key={item.id} item={item} onOpenChanges={onOpenChanges} />
        ))}
      </ToolGroupCard>
      {workStopped(segment.items) ? (
        <StoppedLine resume={workResume(segment.items)} action={resume} />
      ) : null}
    </>
  )
}
