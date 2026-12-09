import { pinnedContextIds, type PinnedContextSlot } from '../../context/pinned'
import type { AssistantPart } from '../../events/body'
import { callIdsIn, freshCallId } from '../../events/dedupe-call-ids'
import type { Event, EventOfType, EventRef } from '../../events/envelope'
import { isNoticeArrival } from '../../events/notice-stage'
import type { ResumeDiscard } from '../../record/resume-point'
import type { ToolCallPart, ToolResultPart, UserContentPart } from '../../message/parts'
import type { UploadPlacement } from '../../uploads/placement'
import type { AssembledMessage } from '../assembled'
import { defineRule, type Rule } from '../rule'
import { agentReportedContent } from './agent-reported-content'
import { keptPartCountsOf, placeToolCall, type KeptPartCounts } from './assistant-layout'
import type { DeliveryContext } from './attachment-parts'
import { noticeRowText, noticeScopeOf } from './notice-row-text'
import { isSpokenPart, operatorStopBlock } from './operator-stop-block'
import { saidContent } from './said-content'
import { toolCallPart, toolResultPart, unsettledResult, type SettledCall } from './tool-settlement'

export { UNSETTLED_CALL } from './tool-settlement'

type OpenMessage =
  | { role: 'user'; content: UserContentPart[] }
  | { role: 'assistant'; content: (AssistantPart | ToolCallPart)[] }
  | { role: 'tool'; content: ToolResultPart[] }

type Group = { message: OpenMessage; origin: EventRef; keptCounts?: KeptPartCounts }

const originOf = (event: Event): EventRef => ({ eventId: event.id, seq: event.seq })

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
  const noticeScope = noticeScopeOf({ events, pinned })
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

    if (event.type === 'agent-reported') {
      groups.push({
        message: { role: 'user', content: agentReportedContent({ event, delivery }) },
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
      continue
    }

    const text = noticeRowText({ event, scope: noticeScope })
    if (text === undefined) continue

    groups.push({
      message: { role: 'user', content: [{ type: 'text', text }] },
      origin: originOf(event),
    })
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
