import type { EventType } from './body'
import type { Event, EventOfType } from './envelope'

export enum ERewindDisposition {
  Discard = 'discard',
  Keep = 'keep',
  KeepUnlessCreatorCut = 'keep-unless-creator-cut',
}

export const REWIND_DISPOSITION = {
  'user-said': ERewindDisposition.Discard,
  'assistant-said': ERewindDisposition.Discard,
  'tool-called': ERewindDisposition.Discard,
  'tool-parked': ERewindDisposition.Discard,
  'tool-dispatched': ERewindDisposition.Discard,
  'tool-result': ERewindDisposition.Discard,
  'tool-denied': ERewindDisposition.Discard,
  'approval-requested': ERewindDisposition.Discard,
  'approval-answered': ERewindDisposition.Discard,
  'operator-input-requested': ERewindDisposition.Discard,
  'operator-input-resolved': ERewindDisposition.Discard,
  'classifier-judged': ERewindDisposition.Discard,
  'context-loaded': ERewindDisposition.Discard,
  'code-quality-reviewed': ERewindDisposition.Discard,
  'directory-changed': ERewindDisposition.Discard,
  'history-compacted': ERewindDisposition.Discard,
  'resume-marked': ERewindDisposition.Discard,
  'command-applied': ERewindDisposition.Discard,
  'loop-watch-verdict': ERewindDisposition.Discard,
  nudge: ERewindDisposition.Discard,
  'sandbox-setup-reported': ERewindDisposition.Discard,
  'pod-ran-out-of-memory': ERewindDisposition.Keep,
  'pod-resize-started': ERewindDisposition.Keep,
  'pod-resized': ERewindDisposition.Keep,
  'session-archived': ERewindDisposition.Keep,
  'turn-failed': ERewindDisposition.Discard,
  parked: ERewindDisposition.Discard,
  rotated: ERewindDisposition.Discard,
  'rotation-pending': ERewindDisposition.Discard,
  'permission-granted': ERewindDisposition.Discard,
  'permission-revoked': ERewindDisposition.Discard,
  'pull-request-linked': ERewindDisposition.Discard,
  'tldr-written': ERewindDisposition.Discard,
  'diagram-repaired': ERewindDisposition.Discard,
  'subscription-created': ERewindDisposition.Discard,
  'subscription-changed': ERewindDisposition.Discard,
  'subscription-ended': ERewindDisposition.Discard,
  'run-failed': ERewindDisposition.Discard,
  'run-failure-dismissed': ERewindDisposition.Discard,
  'worktree-entered': ERewindDisposition.Discard,
  'worktree-exited': ERewindDisposition.Discard,
  'agent-spawned': ERewindDisposition.Discard,
  'agent-restarted': ERewindDisposition.Discard,
  'agent-reported': ERewindDisposition.Discard,
  'agent-files-changed': ERewindDisposition.Discard,
  'agent-model-set': ERewindDisposition.Discard,
  'model-fell-back': ERewindDisposition.Discard,
  'service-started': ERewindDisposition.Discard,
  'background-shell-started': ERewindDisposition.Discard,
  'location-changed': ERewindDisposition.Keep,
  'checkout-observed': ERewindDisposition.Keep,
  'pr-event': ERewindDisposition.Keep,
  'run-event': ERewindDisposition.Keep,
  'mcp-sign-in-granted': ERewindDisposition.Keep,
  'mcp-task-ended': ERewindDisposition.Keep,
  'model-waiting': ERewindDisposition.Keep,
  'model-wait-cleared': ERewindDisposition.Keep,
  'agent-ended': ERewindDisposition.KeepUnlessCreatorCut,
  'service-ended': ERewindDisposition.KeepUnlessCreatorCut,
  'background-shell-ended': ERewindDisposition.KeepUnlessCreatorCut,
  'background-shell-awaiting-input': ERewindDisposition.KeepUnlessCreatorCut,
  'background-shell-matched': ERewindDisposition.KeepUnlessCreatorCut,
  'background-shell-still-running': ERewindDisposition.KeepUnlessCreatorCut,
} as const satisfies Record<EventType, ERewindDisposition>

export type CreatorBoundType = {
  [TType in EventType]: (typeof REWIND_DISPOSITION)[TType] extends ERewindDisposition.KeepUnlessCreatorCut
    ? TType
    : never
}[EventType]

export type CreatorBoundEvent = EventOfType<CreatorBoundType>

export const rewindDisposition = (type: EventType): ERewindDisposition => REWIND_DISPOSITION[type]

export const isCreatorBound = (event: Event): event is CreatorBoundEvent =>
  rewindDisposition(event.type) === ERewindDisposition.KeepUnlessCreatorCut
