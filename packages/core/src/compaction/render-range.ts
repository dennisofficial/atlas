import { isTeammateType } from '../agents/kind'
import { agentLabel } from '../agents/label'
import { attachmentsOf } from '../attachments'
import { laneNameOf } from '../context/envelope'
import { saidBy } from '../events/body'
import type { Event, EventOfType } from '../events/envelope'
import { reachesModel } from '../events/notice-stage'
import { EExecutionLocation } from '../execution/location'
import { elapsedPhrase } from '../shells/elapsed'
import { prEventContent } from '../assembly/rules/pr-event-block'
import { mcpSignInGrantedContent } from '../assembly/rules/mcp-sign-in-granted-block'
import { runEventContent } from '../assembly/rules/run-event-block'
import type { SummarisedType } from './disposition'
import { podOomLine } from '../pod/pod-oom'
import { podResizedLine } from '../pod/pod-resize-notice'

export const PAYLOAD_CHARACTER_LIMIT = 20_000

const PROSE_CHARACTER_LIMIT = Number.POSITIVE_INFINITY

const PROSE_CHARACTER_LIMIT_FOR_NAMING = 600

const ELLIPSIS = '…'

const clipped = (text: string, limit: number): string =>
  text.length <= limit ? text : `${text.slice(0, limit)}${ELLIPSIS}`

function locationPhrase(location: EExecutionLocation): string {
  if (location === EExecutionLocation.Docker) return 'a Docker sandbox'
  if (location === EExecutionLocation.Cloud) return 'a cloud sandbox'
  return "the operator's machine"
}

function jsonOrDescription(value: unknown, limit: number): string {
  if (typeof value === 'string') return clipped(value, limit)

  try {
    return clipped(JSON.stringify(value) ?? String(value), limit)
  } catch {
    return `(unrenderable ${typeof value})`
  }
}

type LineArgs<TType extends SummarisedType> = { event: EventOfType<TType>; limit: number }

const assistantLine = ({ event, limit }: LineArgs<'assistant-said'>): string | undefined => {
  const spoken = event.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim()
  return spoken === '' ? undefined : `Atlas: ${clipped(spoken, limit)}`
}

const toolResultLine = ({ event, limit }: LineArgs<'tool-result'>): string => {
  if (event.error !== undefined)
    return `${event.name} failed: ${clipped(event.error.message, limit)}`
  return `${event.name} returned ${jsonOrDescription(event.modelText ?? event.output, limit)}`
}

const SUMMARISED_LINES: {
  [TType in SummarisedType]: (args: LineArgs<TType>) => string | undefined
} = {
  'user-said': ({ event, limit }) => saidLine(event, limit),
  'assistant-said': assistantLine,
  'tool-called': ({ event, limit }) =>
    `Atlas called ${event.name} with ${jsonOrDescription(event.input, limit)}`,
  'tool-result': toolResultLine,
  'tool-denied': ({ event, limit }) => `${event.name} was denied: ${clipped(event.reason, limit)}`,
  'history-compacted': ({ event }) => `Summary of this thread before this point: ${event.summary}`,
  'agent-ended': ({ event, limit }) =>
    `Sub-agent (${event.agentType}, ${event.intent}) ${event.status}: ${clipped(event.prose, limit)}`,
  'agent-reported': ({ event, limit }) => {
    const named = `${event.agentId} (${agentLabel(event)})`
    const subject = isTeammateType(event.agentType) ? named : `Sub-agent ${named}`
    const sent = attachmentsOf(event)
    const files =
      sent.length === 0
        ? ''
        : ` (attached: ${clipped(
            sent.map((attachment) => attachment.source ?? attachment.name).join(', '),
            limit,
          )})`
    return `${subject} reported: ${clipped(event.prose, limit)}${files}`
  },
  'background-shell-ended': ({ event, limit }) =>
    `Background shell "${event.command}" ${event.status}: ${clipped(event.output, limit)}`,
  'background-shell-still-running': ({ event }) =>
    `Background shell "${event.command}" still running after ${elapsedPhrase(event.runningForMs)}`,
  'background-shell-matched': ({ event, limit }) =>
    `Background shell "${event.command}" matched ${event.pattern}: ${clipped(event.lines, limit)}`,
  'background-shell-awaiting-input': ({ event, limit }) =>
    `Background shell "${event.command}" is waiting for input: ${clipped(event.output, limit)}`,
  'service-ended': ({ event, limit }) =>
    `Service "${event.command}" ${event.status}: ${clipped(event.tail, limit)}`,
  'pr-event': ({ event }) => prEventContent(event),
  'run-event': ({ event }) => runEventContent(event),
  nudge: ({ event, limit }) => `Harness notice: ${clipped(event.text, limit)}`,
  'mcp-sign-in-granted': ({ event }) => mcpSignInGrantedContent(event),
  'mcp-task-ended': ({ event, limit }) =>
    `MCP task for "${event.tool}" on "${event.server}" ${event.outcome}: ${clipped(event.text, limit)}`,
  'sandbox-setup-reported': ({ event }) => `Atlas sandbox setup: ${event.text}`,
  'pod-ran-out-of-memory': ({ event }) => podOomLine(event),
  'pod-resized': ({ event }) => podResizedLine(event),
  parked: ({ event }) => `Atlas parked this session (${event.reason})`,
}

type KeptLineType =
  | 'rotated'
  | 'location-changed'
  | 'worktree-entered'
  | 'worktree-exited'
  | 'directory-changed'
  | 'session-archived'

type KeptLineArgs<TType extends KeptLineType> = { event: EventOfType<TType>; limit: number }

const KEPT_LINES: { [TType in KeptLineType]: (args: KeptLineArgs<TType>) => string } = {
  rotated: ({ event }) => `Handoff brief from the previous rotation: ${event.handoff}`,
  'location-changed': ({ event }) => {
    const base = `Atlas moved this session's processing to ${locationPhrase(event.to)}. Earlier tool results came from ${locationPhrase(event.from)}`
    return event.cwd === undefined ? base : `${base} — the working directory is now ${event.cwd}`
  },
  'worktree-entered': ({ event }) => `Atlas entered worktree ${event.path} (${event.branch})`,
  'worktree-exited': ({ event }) => `Atlas left worktree ${event.path} (${event.action})`,
  'directory-changed': ({ event }) => `Atlas moved the project directory to ${event.path}`,
  'session-archived': ({ event }) =>
    `The session ${event.byTitle ?? event.bySessionId} that spawned this one archived it`,
}

type LineType = SummarisedType | KeptLineType

type LinedEvents = { [TType in LineType]: EventOfType<TType> }

type LineTable = {
  [TType in LineType]: (args: { event: LinedEvents[TType]; limit: number }) => string | undefined
}

const LINES: LineTable = { ...SUMMARISED_LINES, ...KEPT_LINES }

const isLined = (event: Event): event is LinedEvents[LineType] => Object.hasOwn(LINES, event.type)

function render<TType extends LineType>(args: {
  type: TType
  event: LinedEvents[TType]
  limit: number
}): string | undefined {
  return LINES[args.type]({ event: args.event, limit: args.limit })
}

const PROSE_TYPES: ReadonlySet<Event['type']> = new Set<Event['type']>([
  'user-said',
  'assistant-said',
  'agent-ended',
  'agent-reported',
  'history-compacted',
])

function lineOf(args: {
  event: Event
  payloadLimit: number
  proseLimit: number
  operatorLimit: number
}): string | undefined {
  const { event } = args
  if (!reachesModel(event) || !isLined(event)) return undefined
  const limit =
    event.type === 'user-said'
      ? args.operatorLimit
      : PROSE_TYPES.has(event.type)
        ? args.proseLimit
        : args.payloadLimit
  return render({ type: event.type, event, limit })
}

function saidLine(event: EventOfType<'user-said'>, limit: number): string {
  const speaker = laneNameOf({ origin: saidBy(event), sender: event.sender?.session }).heading
  return `${speaker}: ${clipped(event.text, limit)}`
}

const isProse = (event: Event): boolean =>
  event.type === 'history-compacted' ||
  event.type === 'user-said' ||
  event.type === 'assistant-said'

export function proseLinesOf(
  events: readonly Event[],
  { limit = PROSE_CHARACTER_LIMIT_FOR_NAMING }: { limit?: number | undefined } = {},
): string[] {
  return events.filter(isProse).flatMap((event) => {
    const line = lineOf({ event, payloadLimit: limit, proseLimit: limit, operatorLimit: limit })
    return line === undefined ? [] : [line]
  })
}

export function transcriptOfRange({
  events,
  fromSeq = 0,
  throughSeq,
  proseOnly = false,
  payloadLimit = PAYLOAD_CHARACTER_LIMIT,
  proseLimit = PROSE_CHARACTER_LIMIT,
  operatorProseLimit = proseLimit,
}: {
  events: readonly Event[]
  fromSeq?: number | undefined
  throughSeq: number
  proseOnly?: boolean | undefined
  payloadLimit?: number | undefined
  proseLimit?: number | undefined
  operatorProseLimit?: number | undefined
}): string {
  return events
    .filter((event) => event.seq >= fromSeq && event.seq <= throughSeq)
    .filter((event) => !proseOnly || isProse(event))
    .flatMap((event) => {
      const line = lineOf({ event, payloadLimit, proseLimit, operatorLimit: operatorProseLimit })
      return line === undefined ? [] : [line]
    })
    .join('\n')
}
