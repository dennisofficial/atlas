import { ELane, envelopeOf } from '../../context/envelope'
import { contextRenderingsOf } from '../../context/supersede'
import type { Event, EventOfType } from '../../events/envelope'
import { reachesModel } from '../../events/notice-stage'
import { liveNudgeIds } from '../../events/nudges'
import { RESUME_AFTER_INTERRUPTED_TOOL } from '../../events/resume-plan'
import { EResumePoint } from '../../record/resume-point'
import { shellEventContextsOf } from '../../shells/lifecycle'
import {
  backgroundShellAwaitingInputBlock,
  backgroundShellBlock,
  backgroundShellMatchedBlock,
  backgroundShellStillRunningBlock,
} from './background-shell-block'
import { contextLoadedBlock } from './context-loaded-block'
import { mcpSignInGrantedBlock } from './mcp-sign-in-granted-block'
import { mcpTaskEndedBlock } from './mcp-task-ended-block'
import { nudgeBlock } from './nudge-block'
import { podOomBlock } from './pod-oom-block'
import { podResizedBlock } from './pod-resized-block'
import { prEventBlock } from './pr-event-block'
import { rotationPendingBlock } from './rotation-pending-block'
import { runEventBlock } from './run-event-block'
import { sandboxSetupBlock } from './sandbox-setup-block'
import { serviceEndedBlock } from './service-ended-block'
import { sessionArchivedBlock } from './session-archived-block'
import { endingsToldByKill } from './shell-kill-coverage'
import { subscriptionBlock, type SubscriptionLabels } from './subscription-block'

export type NoticeScope = {
  pinned: ReadonlySet<string>
  contextRenderings: ReturnType<typeof contextRenderingsOf>
  nudging: ReturnType<typeof liveNudgeIds>
  toldByKill: ReturnType<typeof endingsToldByKill>
  shellContexts: ReturnType<typeof shellEventContextsOf>
  subscriptionLabels: SubscriptionLabels
}

export const noticeScopeOf = ({
  events,
  pinned,
}: {
  events: readonly Event[]
  pinned: ReadonlySet<string>
}): NoticeScope => ({
  pinned,
  contextRenderings: contextRenderingsOf(events),
  nudging: liveNudgeIds(events),
  toldByKill: endingsToldByKill(events),
  shellContexts: shellEventContextsOf(events),
  subscriptionLabels: new Map(),
})

const resumeInterruptedBlock = (): string =>
  envelopeOf({ lane: ELane.Notice, source: 'resume', body: RESUME_AFTER_INTERRUPTED_TOOL })

function contextLoadedText({
  event,
  scope,
}: {
  event: EventOfType<'context-loaded'>
  scope: NoticeScope
}): string | undefined {
  if (scope.pinned.has(event.id)) return undefined
  const rendering = scope.contextRenderings.get(event.id)
  if (rendering === undefined) return undefined
  return contextLoadedBlock({ event, rendering })
}

export function noticeRowText({
  event,
  scope,
}: {
  event: Event
  scope: NoticeScope
}): string | undefined {
  const shellContext = scope.shellContexts.get(event.id)
  switch (event.type) {
    case 'context-loaded':
      return contextLoadedText({ event, scope })
    case 'nudge':
      return scope.nudging.has(event.id) ? nudgeBlock(event) : undefined
    case 'mcp-sign-in-granted':
      return mcpSignInGrantedBlock(event)
    case 'mcp-task-ended':
      return mcpTaskEndedBlock(event)
    case 'resume-marked':
      return event.point === EResumePoint.ToolInterrupted ? resumeInterruptedBlock() : undefined
    case 'sandbox-setup-reported':
      return sandboxSetupBlock(event)
    case 'background-shell-ended':
      return scope.toldByKill.has(event.id) ? undefined : backgroundShellBlock(event, shellContext)
    case 'background-shell-awaiting-input':
      return backgroundShellAwaitingInputBlock(event, shellContext)
    case 'background-shell-matched':
      return backgroundShellMatchedBlock(event, shellContext)
    case 'background-shell-still-running':
      return backgroundShellStillRunningBlock(event, shellContext)
    case 'service-ended':
      return reachesModel(event) ? serviceEndedBlock(event) : undefined
    case 'pr-event':
      return prEventBlock(event)
    case 'run-event':
      return runEventBlock(event)
    case 'subscription-created':
    case 'subscription-changed':
    case 'subscription-ended':
      return subscriptionBlock({ event, labels: scope.subscriptionLabels })
    case 'rotation-pending':
      return rotationPendingBlock(event)
    case 'pod-ran-out-of-memory':
      return podOomBlock(event)
    case 'pod-resized':
      return podResizedBlock(event)
    case 'session-archived':
      return sessionArchivedBlock(event)
    default:
      return undefined
  }
}
