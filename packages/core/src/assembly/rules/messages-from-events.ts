import {
  agentSaid,
  ELane,
  envelopeOf,
  laneNameOf,
  operatorSaid,
  replyHintOf,
} from '../../context/envelope'
import { pinnedContextIds, type PinnedContextSlot } from '../../context/pinned'
import { contextRenderingsOf } from '../../context/supersede'
import { EMessageOrigin, saidBy, type AssistantPart } from '../../events/body'
import { callIdsIn, freshCallId } from '../../events/dedupe-call-ids'
import type { Event, EventOfType, EventRef } from '../../events/envelope'
import { isNoticeArrival, reachesModel } from '../../events/notice-stage'
import { liveNudgeIds } from '../../events/nudges'
import { RESUME_AFTER_INTERRUPTED_TOOL } from '../../events/resume-plan'
import { EResumePoint, type ResumeDiscard } from '../../record/resume-point'
import { attachmentsOf, mediaFilesOf, uploadsOf } from '../../attachments'
import type { ToolCallPart, ToolResultPart, UserContentPart } from '../../message/parts'
import { shellEventContextsOf } from '../../shells/lifecycle'
import type { AssembledMessage } from '../assembled'
import { defineRule, type Rule } from '../rule'
import {
  backgroundShellAwaitingInputBlock,
  backgroundShellBlock,
  backgroundShellMatchedBlock,
  backgroundShellStillRunningBlock,
} from './background-shell-block'
import { attachmentPartsOf, type DeliveryContext } from './attachment-parts'
import { agentReportedContent } from './agent-reported-content'
import { rotationPendingBlock } from './rotation-pending-block'
import { nudgeBlock } from './nudge-block'
import { mcpSignInGrantedBlock } from './mcp-sign-in-granted-block'
import { isSpokenPart, operatorStopBlock } from './operator-stop-block'
import { keptPartCountsOf, placeToolCall, type KeptPartCounts } from './assistant-layout'
import { podOomBlock } from './pod-oom-block'
import { podResizedBlock } from './pod-resized-block'
import { prEventBlock } from './pr-event-block'
import { runEventBlock } from './run-event-block'
import { sandboxSetupBlock } from './sandbox-setup-block'
import { sessionArchivedBlock } from './session-archived-block'
import { serviceEndedBlock } from './service-ended-block'
import { subscriptionBlock, type SubscriptionLabels } from './subscription-block'
import { attachedFilesBlock, SENDER_ATTACHED } from './attached-files-block'
import { contextLoadedBlock } from './context-loaded-block'
import type { UploadPlacement } from '../../uploads/placement'
import { endingsToldByKill } from './shell-kill-coverage'

type OpenMessage =
  | { role: 'user'; content: UserContentPart[] }
  | { role: 'assistant'; content: (AssistantPart | ToolCallPart)[] }
  | { role: 'tool'; content: ToolResultPart[] }

type Group = { message: OpenMessage; origin: EventRef; keptCounts?: KeptPartCounts }

const originOf = (event: Event): EventRef => ({ eventId: event.id, seq: event.seq })

const NOTHING_TO_SAY = '(no output)'

const unrenderable = (output: unknown): string => `(unrenderable ${typeof output} output)`

const readableText = (text: string): string => (text.trim() === '' ? NOTHING_TO_SAY : text)

function renderOutput(output: unknown): string {
  if (typeof output === 'string') return readableText(output)
  if (output === undefined || output === null) return NOTHING_TO_SAY
  if (typeof output === 'bigint') return output.toString()
  if (typeof output === 'number' && !Number.isFinite(output)) return String(output)

  try {
    return JSON.stringify(output) ?? unrenderable(output)
  } catch {
    return unrenderable(output)
  }
}

function toolCallPart(event: EventOfType<'tool-called'>, callId: string): ToolCallPart {
  return { type: 'tool-call', toolCallId: callId, toolName: event.name, input: event.input }
}

type Settlement = EventOfType<'tool-result'> | EventOfType<'tool-denied'>

type SettledCall = { part: ToolResultPart; origin: EventRef }

export const UNSETTLED_CALL = 'This tool call did not complete and returned no result.'
function unsettledResult(call: ToolCallPart): ToolResultPart {
  return {
    type: 'tool-result',
    toolCallId: call.toolCallId,
    toolName: call.toolName,
    output: { type: 'error-text', value: UNSETTLED_CALL },
  }
}

function settlementOutput(event: Settlement): ToolResultPart['output'] {
  if (event.type === 'tool-denied') return { type: 'error-text', value: event.reason }
  if (event.error !== undefined) return { type: 'error-text', value: event.error.message }
  if (event.modelParts !== undefined && event.modelParts.length > 0) {
    return { type: 'content', value: event.modelParts }
  }
  if (event.modelText !== undefined) return { type: 'text', value: readableText(event.modelText) }
  return { type: 'text', value: renderOutput(event.output) }
}

function toolResultPart(event: Settlement, callId: string): ToolResultPart {
  const discovered =
    event.type === 'tool-result' && event.error === undefined ? event.discoveredTools : undefined
  return {
    type: 'tool-result',
    toolCallId: callId,
    toolName: event.name,
    output: settlementOutput(event),
    ...(discovered === undefined ? {} : { discoveredTools: discovered }),
  }
}

function appendCall({
  groups,
  event,
  open,
  callId,
}: {
  groups: Group[]
  event: EventOfType<'tool-called'>
  open: Group | undefined
  callId: string
}): Group {
  const part = toolCallPart(event, callId)

  if (open !== undefined && open.message.role === 'assistant') {
    placeToolCall({
      content: open.message.content,
      call: part,
      precedingParts: event.precedingParts,
      keptCounts: open.keptCounts,
    })
    return open
  }

  const group: Group = { message: { role: 'assistant', content: [part] }, origin: originOf(event) }
  groups.push(group)
  return group
}

/**
 * A file too heavy to send is named rather than shown: the model keeps a path it can `read`,
 * where an inlined one over the ceiling would fail the whole step instead of just the attachment.
 */
function saidContent({
  event,
  placements,
  delivery,
}: {
  event: EventOfType<'user-said'>
  placements: ReadonlyMap<string, UploadPlacement> | undefined
  delivery: DeliveryContext
}): UserContentPart[] {
  const attachments = attachmentsOf(event)
  const { shown, named, shownFiles } = attachmentPartsOf({ attachments, delivery })
  const uploads = uploadsOf(attachments)
  const mediaFiles = mediaFilesOf(attachments)

  const said = [event.text, ...named].join('\n')
  const from = saidBy(event)
  const fromOperator = from === EMessageOrigin.Operator && event.sender === undefined
  const text = fromOperator
    ? operatorSaid({ text: said })
    : agentSaid({
        from: laneNameOf({ origin: from, sender: event.sender?.session }).phrase,
        text: replyHintOf({ from, sender: event.sender?.session, said }),
      })

  return [
    { type: 'text', text },
    ...(uploads.length === 0 && mediaFiles.length === 0
      ? []
      : [
          {
            type: 'text' as const,
            text: attachedFilesBlock({
              uploads,
              mediaFiles,
              placements,
              shownFiles,
              intro: fromOperator ? undefined : SENDER_ATTACHED,
            }),
          },
        ]),
    ...shown,
  ]
}

const resumeInterruptedBlock = (): string =>
  envelopeOf({ lane: ELane.Notice, source: 'resume', body: RESUME_AFTER_INTERRUPTED_TOOL })

const discardRangesOf = (events: readonly Event[]): readonly ResumeDiscard[] =>
  events.flatMap((event) => (event.type === 'resume-marked' ? event.discards : []))

const isDiscarded = (params: { ranges: readonly ResumeDiscard[]; seq: number }): boolean =>
  params.ranges.some((range) => range.fromSeq <= params.seq && params.seq <= range.throughSeq)

type Walk = { groups: readonly Group[]; settlements: ReadonlyMap<string, SettledCall> }

function walkEvents({
  events,
  placements,
  delivery,
  pinned,
}: {
  events: readonly Event[]
  placements: ReadonlyMap<string, UploadPlacement> | undefined
  delivery: DeliveryContext
  pinned: ReadonlySet<string>
}): Walk {
  const groups: Group[] = []
  const settlements = new Map<string, SettledCall>()
  const claimedCallIds = new Set<string>()
  const unavailableCallIds = new Set<string>(callIdsIn(events))
  const openCallIds = new Map<string, string[]>()
  const contextRenderings = contextRenderingsOf(events)
  const nudging = liveNudgeIds(events)
  const toldByKill = endingsToldByKill(events)
  const shellContexts = shellEventContextsOf(events)
  const subscriptionLabels: SubscriptionLabels = new Map()
  const discards = discardRangesOf(events)
  let openAssistant: Group | undefined

  for (const event of events) {
    if (isNoticeArrival(event)) continue
    if (isDiscarded({ ranges: discards, seq: event.seq })) continue

    if (event.type === 'assistant-said') {
      if (event.aborted === 'handoff') {
        openAssistant = undefined
        continue
      }
      const stopped = event.stopped === true
      const keeps = stopped ? isSpokenPart : () => true
      openAssistant = {
        message: { role: 'assistant', content: event.parts.filter(keeps) },
        origin: originOf(event),
        keptCounts: keptPartCountsOf({ parts: event.parts, keeps }),
      }
      groups.push(openAssistant)
      if (stopped) {
        groups.push({
          message: { role: 'user', content: [{ type: 'text', text: operatorStopBlock() }] },
          origin: originOf(event),
        })
      }
      continue
    }

    if (event.type === 'tool-called') {
      const emittedId = claimedCallIds.has(event.callId)
        ? freshCallId({ oldId: event.callId, taken: unavailableCallIds })
        : event.callId
      claimedCallIds.add(emittedId)
      unavailableCallIds.add(emittedId)
      const open = openCallIds.get(event.callId) ?? []
      open.push(emittedId)
      openCallIds.set(event.callId, open)
      openAssistant = appendCall({ groups, event, open: openAssistant, callId: emittedId })
      continue
    }

    openAssistant = undefined

    if (event.type === 'user-said') {
      groups.push({
        message: { role: 'user', content: saidContent({ event, placements, delivery }) },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'context-loaded') {
      if (pinned.has(event.id)) continue
      const rendering = contextRenderings.get(event.id)
      if (rendering === undefined) continue

      const text = contextLoadedBlock({ event, rendering })
      groups.push({
        message: { role: 'user', content: [{ type: 'text', text }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'nudge') {
      if (!nudging.has(event.id)) continue

      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: nudgeBlock(event) }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'mcp-sign-in-granted') {
      groups.push({
        message: {
          role: 'user',
          content: [{ type: 'text', text: mcpSignInGrantedBlock(event) }],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'resume-marked') {
      if (event.point !== EResumePoint.ToolInterrupted) continue

      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: resumeInterruptedBlock() }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'sandbox-setup-reported') {
      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: sandboxSetupBlock(event) }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'background-shell-ended') {
      if (toldByKill.has(event.id)) continue

      groups.push({
        message: {
          role: 'user',
          content: [
            { type: 'text', text: backgroundShellBlock(event, shellContexts.get(event.id)) },
          ],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'background-shell-awaiting-input') {
      groups.push({
        message: {
          role: 'user',
          content: [
            {
              type: 'text',
              text: backgroundShellAwaitingInputBlock(event, shellContexts.get(event.id)),
            },
          ],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'background-shell-matched') {
      groups.push({
        message: {
          role: 'user',
          content: [
            { type: 'text', text: backgroundShellMatchedBlock(event, shellContexts.get(event.id)) },
          ],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'background-shell-still-running') {
      groups.push({
        message: {
          role: 'user',
          content: [
            {
              type: 'text',
              text: backgroundShellStillRunningBlock(event, shellContexts.get(event.id)),
            },
          ],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'service-ended') {
      if (!reachesModel(event)) continue
      groups.push({
        message: {
          role: 'user',
          content: [{ type: 'text', text: serviceEndedBlock(event) }],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'pr-event') {
      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: prEventBlock(event) }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'run-event') {
      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: runEventBlock(event) }] },
        origin: originOf(event),
      })
      continue
    }

    if (
      event.type === 'subscription-created' ||
      event.type === 'subscription-changed' ||
      event.type === 'subscription-ended'
    ) {
      const text = subscriptionBlock({ event, labels: subscriptionLabels })
      if (text === undefined) continue

      groups.push({
        message: { role: 'user', content: [{ type: 'text', text }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'agent-reported') {
      groups.push({
        message: { role: 'user', content: agentReportedContent({ event, delivery }) },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'rotation-pending') {
      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: rotationPendingBlock(event) }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'agent-restarted') continue

    if (event.type === 'pod-ran-out-of-memory') {
      const text = podOomBlock(event)
      if (text === undefined) continue

      groups.push({
        message: { role: 'user', content: [{ type: 'text', text }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'pod-resized') {
      groups.push({
        message: { role: 'user', content: [{ type: 'text', text: podResizedBlock(event) }] },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'session-archived') {
      groups.push({
        message: {
          role: 'user',
          content: [{ type: 'text', text: sessionArchivedBlock(event) }],
        },
        origin: originOf(event),
      })
      continue
    }

    if (event.type === 'tool-result' || event.type === 'tool-denied') {
      const open = openCallIds.get(event.callId) ?? []
      const latest = open.at(-1)
      if (latest !== undefined) open.pop()
      const settledId = latest ?? event.callId
      settlements.set(settledId, {
        part: toolResultPart(event, settledId),
        origin: originOf(event),
      })
    }
  }

  return { groups, settlements }
}

function messagesForGroup({
  group,
  settlements,
}: {
  group: Group
  settlements: ReadonlyMap<string, SettledCall>
}): AssembledMessage[] {
  if (group.message.content.length === 0) return []

  const self: AssembledMessage = { message: group.message, origin: group.origin }
  if (group.message.role !== 'assistant') return [self]

  const calls = group.message.content.flatMap((part) => (part.type === 'tool-call' ? [part] : []))
  if (calls.length === 0) return [self]

  const answers = calls.map((call) => settlements.get(call.toolCallId))
  const content = calls.map((call, index) => answers[index]?.part ?? unsettledResult(call))
  const origin = answers.find((answer) => answer !== undefined)?.origin ?? group.origin

  return [self, { message: { role: 'tool', content }, origin }]
}

export function messagesFromEvents({
  pins = [],
}: {
  pins?: readonly PinnedContextSlot[]
} = {}): Rule {
  return defineRule({
    name: 'messagesFromEvents',
    apply: (input, ctx) => {
      const { groups, settlements } = walkEvents({
        events: ctx.events,
        pinned: pinnedContextIds({ events: ctx.events, pins }),
        placements: ctx.uploads,
        delivery: {
          capabilities: ctx.imageCapabilities,
          urls: ctx.mediaUrls,
          placements: ctx.uploads,
        },
      })

      return {
        system: input.system,
        messages: groups.flatMap((group) => messagesForGroup({ group, settlements })),
      }
    },
  })
}
