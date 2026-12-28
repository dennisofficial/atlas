import type { ContextPart } from '../assembly/context-breakdown'
import type { ELane } from '../context/envelope'
import type { Attachment } from '../attachments/attachment'
import type { SaidFile, SaidImage, SaidMedia, SaidUpload } from '../attachments/legacy-said'
import type { DiagramRepairedBody } from '../diagrams/diagram-body'
import type { EMcpTaskEndReason, EMcpTaskOutcome } from '../mcp/task'
import type { ReasoningPart, TextPart } from '../message/parts'
import type { EModelWaitCause, WaitEpisodeRef, WaitingForModel } from '../model-recovery/waiting'
import type { EFinishReason, ModelUsage } from '../stream/chunk'
import type { ETldrStatus } from '../tldr/status'
import type { RunFailure } from './run-failure'
import type { AgentEventBody } from './agent-body'
import type { PodEventBody } from './pod-body'
import type { PolicyEventBody } from './policy-body'
import type { PrEventBody } from './pr-body'
import type { RunEventBody } from './run-body'
import type { BackgroundShellEventBody, ServiceEventBody } from './shell-body'
import type { SubscriptionEventBody } from './subscription-body'
import type { ToolEventBody } from './tool-body'
import type { WorkspaceEventBody } from './workspace-body'

export { EDecision } from './tool-body'
export { ELocationChangeCause, EWorktreeExit } from './workspace-body'

/** What the provider reported for the model call that wrote this event, and the window it ran in. */
export type StepReading = ModelUsage & {
  contextWindow?: number | undefined
  requestChars?: number | undefined
  providerId?: string | undefined
  modelId?: string | undefined
  costUsd?: number | undefined
  breakdown?: readonly ContextPart[] | undefined
}

export enum ECompactionAnchor {
  Prefix = 'prefix',
  Suffix = 'suffix',
}

export enum EOperatorInputOutcome {
  Delivered = 'delivered',
  Undelivered = 'undelivered',
  Cancelled = 'cancelled',
}

export enum EMessageOrigin {
  Operator = 'operator',
  ParentAgent = 'parent-agent',
  PeerAgent = 'peer-agent',
  ChildAgent = 'child-agent',
  Routine = 'routine',
}

export enum EPullRequestState {
  Open = 'open',
  Draft = 'draft',
  Merged = 'merged',
  Closed = 'closed',
}

export enum EPrEventKind {
  Comment = 'comment',
  Review = 'review',
  ReviewComment = 'review-comment',
  Verdict = 'verdict',
  Mergeability = 'mergeability',
  State = 'state',
  MergeQueue = 'merge-queue',
  AutoMergeOff = 'auto-merge-off',
  CiRestarted = 'ci-restarted',
}

export enum EMergeQueueMove {
  Entered = 'entered',
  Left = 'left',
}

export enum EPrReviewState {
  Approved = 'approved',
  ChangesRequested = 'changes_requested',
  Commented = 'commented',
}

export enum EPrVerdict {
  Green = 'green',
  Failed = 'failed',
}

export const saidBy = (said: { via?: EMessageOrigin | undefined }): EMessageOrigin =>
  said.via ?? EMessageOrigin.Operator

export enum EAssistantPlaceholder {
  NoContent = 'no-content',
}

export enum EResumePoint {
  Clean = 'clean',
  ToolInterrupted = 'tool-interrupted',
  NotResumable = 'not-resumable',
}

export type ResumeDiscard = { fromSeq: number; throughSeq: number }

export type LegacyCodeQualityReviewedBody = { type: 'code-quality-reviewed' }

export type AssistantPart = TextPart | ReasoningPart

export type RotationPendingAgent = {
  agentId: string
  agentType?: string | undefined
  intent?: string | undefined
}

export type EventBody =
  | {
      type: 'user-said'
      text: string
      sender?: { session: string } | undefined
      via?: EMessageOrigin | undefined
      lane?: ELane | undefined
      requestId?: string | undefined
      inboxId?: number | undefined
      clientId?: string | undefined
      images?: readonly SaidImage[] | undefined
      files?: readonly SaidFile[] | undefined
      uploads?: readonly SaidUpload[] | undefined
      media?: readonly SaidMedia[] | undefined
      attachments?: readonly Attachment[] | undefined
    }
  | {
      type: 'assistant-said'
      parts: readonly AssistantPart[]
      interrupted?: boolean | undefined
      placeholder?: EAssistantPlaceholder | undefined
      aborted?: 'handoff' | undefined
      stopped?: true | undefined
      fast?: true | undefined
      finish?: EFinishReason | undefined
      usage?: StepReading | undefined
      attachments?: readonly Attachment[] | undefined
    }
  | ToolEventBody
  | {
      type: 'context-loaded'
      slot: string
      key: string
      content: string
      triggeredBy?: string | undefined
    }
  | { type: 'nudge'; text: string; lifetimeSteps: number; contextTokens?: number | undefined }
  | { type: 'mcp-sign-in-granted'; server: string }
  | {
      type: 'mcp-task-ended'
      server: string
      tool: string
      taskId: string
      toolCallId: string
      startedAt: string
      outcome: EMcpTaskOutcome
      reason?: EMcpTaskEndReason | undefined
      text: string
    }
  | PodEventBody
  | { type: 'session-archived'; bySessionId: string; byTitle?: string | undefined }
  | {
      type: 'turn-failed'
      message: string
      modelId?: string | undefined
      providerId?: string | undefined
    }
  | {
      type: 'loop-watch-verdict'
      consulted: boolean
      looping: boolean
      probability?: number | undefined
      loopStartSeq?: number | undefined
      steps: number
      fault?: string | undefined
    }
  | WorkspaceEventBody
  | {
      type: 'rotation-pending'
      agents: readonly RotationPendingAgent[]
      auto?: { percent: number } | undefined
      instructions?: string | undefined
      inboxId?: number | undefined
    }
  | {
      type: 'rotated'
      handoff: string
      instructions?: string | undefined
      auto?: { percent: number } | undefined
      inboxId?: number | undefined
    }
  | {
      type: 'parked'
      reason: string
      turnRunning: boolean
      childrenRunning: number
      shellsRunning: number
      servicesRunning: number
      clientsAttached: number
    }
  | {
      type: 'operator-input-requested'
      requestId: string
      description: string
      url?: string | undefined
      path: string
    }
  | {
      type: 'operator-input-resolved'
      requestId: string
      outcome: EOperatorInputOutcome
      bytes?: number | undefined
    }
  | BackgroundShellEventBody
  | ServiceEventBody
  | AgentEventBody
  | {
      type: 'resume-marked'
      point: EResumePoint.Clean | EResumePoint.ToolInterrupted
      discards: readonly ResumeDiscard[]
      callIds: readonly string[]
      inboxId?: number | undefined
    }
  | { type: 'command-applied'; inboxId: number; name: string }
  | PolicyEventBody
  | SubscriptionEventBody
  | PrEventBody
  | RunEventBody
  | DiagramRepairedBody
  | {
      type: 'history-compacted'
      anchor: ECompactionAnchor
      fromSeq: number
      throughSeq: number
      summary: string
      replaced: number
      usage?: StepReading | undefined
      auto?: boolean | undefined
    }
  | { type: 'permission-revoked'; grantId: string }
  | LegacyCodeQualityReviewedBody
  | {
      type: 'tldr-written'
      anchorSeq: number
      throughSeq: number
      text: string
      modelId: string
      status?: ETldrStatus | undefined
    }
  | { type: 'run-failed'; failure: RunFailure }
  | { type: 'run-failure-dismissed'; failureSeq: number }
  | { type: 'model-waiting'; waiting: WaitingForModel }
  | { type: 'model-wait-cleared'; episode: WaitEpisodeRef; cause: EModelWaitCause }

export type EventDraft = EventBody

export type EventType = EventBody['type']
