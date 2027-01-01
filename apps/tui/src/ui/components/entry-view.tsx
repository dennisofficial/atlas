import React from 'react'

import type { WorkSegmentSummary } from '@dltech/atlas-client/transcript'
import { EMcpTaskEndingTone } from '@dltech/atlas-client/transcript'

import { EEntryKind, type TranscriptEntry } from '../../store'
import type { PodStartSignal } from '../pod-start-signal'
import { theme } from '../theme'
import type { EMark } from '../tool-marks'
import { CompactedBlock } from './blocks/compacted-block'
import { ModelSaidBlock } from './blocks/model-said-block'
import { NoticeBlock } from './blocks/notice-block'
import { SaidAttachments } from './blocks/said-attachments'
import { SandboxWakeBlock } from './blocks/sandbox-wake-block'
import { SignInCard } from './blocks/sign-in-card'
import { SystemContextBlock } from './blocks/system-context-block'
import { ThinkingBlock } from './blocks/thinking-block'
import { TldrBlock } from './blocks/tldr-block'
import { ToolRunBlock } from './blocks/tool-run-block'
import { TurnEndedBlock } from './blocks/turn-ended-block'
import { RotatedDivider } from './rotated-divider'
import { UserBlock } from './blocks/user-block'

const SHELL_OUTPUT_HINT = '↵ output'

const PRINTED_NOTHING = 'printed nothing'

const MATCHED_LINES_HINT = '↵ matches'

const MATCHED_NOTHING = 'matched nothing'

const AGENT_REPORT_HINT = '↵ report'

const CONTEXT_HINT = '↵ context'

const REPORTED_NOTHING = 'reported nothing'

const PR_EVENT_BODY_HINT = '↵ body'

function DerivedEntryView(props: {
  entry: TranscriptEntry
  width: number
  expanded?: boolean
  onToggle?: (key: string) => void
  /**
   * Where the session is standing, so a tool row can say `src/ui/theme.ts` rather than the absolute
   * path the tool was actually handed.
   */
  cwd?: string
  /** The entry's own slice of the expansion set — a tool run or a context group owns several levels of it, not one flag. */
  opened?: ReadonlySet<string>
  /** Whether the entry above was also a tool run, so this one continues a cluster rather than opening one. */
  continues?: boolean
  trailing?: boolean
  /** How loudly a tool row's gutter should speak. Defaults to the shipped style. */
  mark?: EMark
  latestWake?: boolean
  podStart?: PodStartSignal
  openTaskCallIds?: ReadonlySet<string>
  turnSummary?: WorkSegmentSummary | undefined
  onBeginSignIn?: React.ComponentProps<typeof SignInCard>['onBegin']
}): React.ReactNode {
  const { entry, onToggle, onBeginSignIn: onBegin } = props

  switch (entry.kind) {
    case EEntryKind.OperatorSaid:
      return (
        <UserBlock
          said={entry.said}
          width={props.width}
          skills={entry.skills}
          files={entry.files}
          attachments={entry.attachments}
        />
      )

    case EEntryKind.ModelSaid:
      return <ModelSaidBlock entry={entry} width={props.width} />

    case EEntryKind.ModelThought:
      return (
        <ThinkingBlock
          text={entry.text}
          width={props.width}
          streaming={entry.streaming}
          heldOpen={entry.heldOpen}
          interrupted={entry.interrupted}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.ToolsRan:
      return (
        <ToolRunBlock
          run={entry.run}
          width={props.width}
          cwd={props.cwd ?? ''}
          {...(props.continues === undefined ? {} : { continues: props.continues })}
          {...(props.mark === undefined ? {} : { mark: props.mark })}
          {...(props.opened === undefined ? {} : { opened: props.opened })}
          {...(props.openTaskCallIds === undefined
            ? {}
            : { openTaskCallIds: props.openTaskCallIds })}
          active={!entry.interrupted}
          trailing={props.trailing === true}
          {...(onToggle ? { onToggle } : {})}
        />
      )

    case EEntryKind.HistoryCompacted:
      return (
        <CompactedBlock
          text={entry.text}
          width={props.width}
          compactedEntries={entry.compactedEntries}
          automatic={entry.automatic === true}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.BackgroundShellAwaitingInput:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.output}
          failed
          width={props.width}
          openHint={SHELL_OUTPUT_HINT}
          silentNote={PRINTED_NOTHING}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.BackgroundShellMatched:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.output}
          failed={false}
          width={props.width}
          openHint={MATCHED_LINES_HINT}
          silentNote={MATCHED_NOTHING}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.BackgroundShellStillRunning:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.output}
          failed={false}
          width={props.width}
          openHint={SHELL_OUTPUT_HINT}
          silentNote={PRINTED_NOTHING}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.BackgroundShellEnded:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.output}
          failed={entry.failed}
          width={props.width}
          openHint={SHELL_OUTPUT_HINT}
          silentNote={PRINTED_NOTHING}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.McpTaskEnded:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.output}
          failed={entry.tone === EMcpTaskEndingTone.Failed}
          quiet={entry.tone === EMcpTaskEndingTone.Quiet}
          attention={entry.tone === EMcpTaskEndingTone.Attention}
          width={props.width}
          openHint={SHELL_OUTPUT_HINT}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.ServiceEnded:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.output}
          failed={entry.failed}
          width={props.width}
          openHint={SHELL_OUTPUT_HINT}
          silentNote={PRINTED_NOTHING}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.AgentEnded:
      return (
        <box flexDirection="column" flexShrink={0}>
          <NoticeBlock
            text={entry.text}
            body={entry.report}
            failed={entry.failed}
            width={props.width}
            openHint={AGENT_REPORT_HINT}
            silentNote={REPORTED_NOTHING}
            expanded={props.expanded ?? false}
            {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
          />
          <SaidAttachments attachments={entry.attachments} />
        </box>
      )

    case EEntryKind.AgentReported:
      return (
        <box flexDirection="column" flexShrink={0}>
          <NoticeBlock
            text={entry.text}
            body={entry.report}
            failed={false}
            width={props.width}
            openHint={AGENT_REPORT_HINT}
            expanded={props.expanded ?? true}
            {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
          />
          <SaidAttachments attachments={entry.attachments} />
        </box>
      )

    case EEntryKind.PrEvent:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.body}
          failed={entry.failed}
          width={props.width}
          openHint={PR_EVENT_BODY_HINT}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.TldrWritten:
      return (
        <TldrBlock
          text={entry.text}
          width={props.width}
          {...(entry.status === undefined ? {} : { status: entry.status })}
          {...(entry.streaming === undefined ? {} : { streaming: entry.streaming })}
        />
      )

    case EEntryKind.TurnEnded:
      return (
        <TurnEndedBlock
          durationMs={entry.durationMs}
          outputTokens={entry.outputTokens}
          endedAt={entry.endedAt}
          interrupted={entry.interrupted}
          summary={props.turnSummary}
        />
      )

    case EEntryKind.ModelFellBack:
      return (
        <NoticeBlock
          text={entry.text}
          body={entry.content}
          failed={false}
          attention
          width={props.width}
          openHint={CONTEXT_HINT}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.SandboxNotice:
      return (
        <box flexDirection="row" marginBottom={1} flexShrink={0}>
          <text fg={entry.failed ? theme.warn : theme.dim}>{entry.text}</text>
        </box>
      )

    case EEntryKind.SandboxWake:
      return (
        <SandboxWakeBlock
          entry={entry}
          width={props.width}
          expanded={props.expanded ?? false}
          latest={props.latestWake === true}
          {...(props.podStart === undefined ? {} : { podStart: props.podStart })}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.PodOom:
      return (
        <box flexDirection="row" marginBottom={1} flexShrink={0}>
          <text fg={theme.warn}>{entry.text}</text>
        </box>
      )

    case EEntryKind.SignIn:
      return <SignInCard entry={entry} width={props.width} onBegin={onBegin} />

    case EEntryKind.OperatorInput:
    case EEntryKind.OperatorRequest:
    case EEntryKind.RotationPending:
    case EEntryKind.SummaryWritten:
      return (
        <box flexDirection="row" marginBottom={1} flexShrink={0}>
          <text fg={theme.dim}>{entry.text}</text>
        </box>
      )

    case EEntryKind.SystemContext:
      return (
        <SystemContextBlock
          entry={entry}
          width={props.width}
          expanded={props.expanded ?? false}
          {...(props.opened === undefined ? {} : { opened: props.opened })}
          {...(onToggle ? { onToggle } : {})}
        />
      )

    case EEntryKind.SystemNotice:
      return (
        <NoticeBlock
          text={`Atlas noticed — ${entry.text}`}
          body={entry.content}
          failed={false}
          quiet
          width={props.width}
          openHint={CONTEXT_HINT}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    case EEntryKind.AgentSaid:
      return (
        <box flexDirection="column" flexShrink={0}>
          <NoticeBlock
            text={entry.text}
            body=""
            failed={false}
            width={props.width}
            openHint={AGENT_REPORT_HINT}
            expanded={false}
          />
          <SaidAttachments attachments={entry.attachments} />
        </box>
      )

    case EEntryKind.Rotated:
      return (
        <RotatedDivider
          width={props.width}
          text={entry.text}
          handoff={entry.handoff}
          instructions={entry.instructions}
          expanded={props.expanded ?? false}
          {...(onToggle ? { onToggle: () => onToggle(entry.key) } : {})}
        />
      )

    default: {
      const unrendered: never = entry
      return unrendered
    }
  }
}

/** Holds only because the store settles unchanged entries onto their previous identity. */
export const EntryView = React.memo(DerivedEntryView)
