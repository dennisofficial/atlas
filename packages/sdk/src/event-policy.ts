import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
import type { Event, RecordEvent } from '@dltech/atlas-core'

import type { AgentEvent } from './events'
import type { AgentEventEgress } from './redact-event'
import type { RestoreChatOptions, RestoredToolInput } from './vercel/chat-types'
import {
  userMessageOf,
  type StreamedUserMessage,
  type UserMessagePart,
} from './vercel/user-messages'

/** How the policy left one field: a safe summary, or nothing at all. */
export type EventPolicyField = 'summary' | 'withheld'

/** The marker a transformed event carries, so a reader shows it unchanged. */
export type EventPolicyMark = {
  input?: EventPolicyField | undefined
  result?: EventPolicyField | undefined
}

/** What may leave the process. Unset fields use the defaults of the matching reader option. */
export type EventPolicy = {
  includeToolInputs?: RestoreChatOptions['includeToolInputs']
  includeToolResults?: RestoreChatOptions['includeToolResults']
  includeReasoning?: boolean | undefined
  includeUserMessages?:
    | boolean
    | ((message: StreamedUserMessage) => UserMessagePart | undefined)
    | undefined
  includeErrorText?: boolean | undefined
}

/** The neutral text that replaces error and failure messages when `includeErrorText` is false. */
export const WITHHELD_ERROR_TEXT = 'The failure was withheld.'

type CalledRow = Extract<RecordEvent, { type: 'tool-called' }>
type ResultRow = Extract<RecordEvent, { type: 'tool-result' }>
type SaidRow = Extract<RecordEvent, { type: 'user-said' }>
type AssistantRow = Extract<RecordEvent, { type: 'assistant-said' }>
type FailedRow = Extract<RecordEvent, { type: 'turn-failed' }>

const fieldOf = (value: unknown): EventPolicyField | undefined =>
  value === 'summary' || value === 'withheld' ? value : undefined

/** The mark a transformed event carries, or `undefined` when it is raw. */
export const eventPolicyMarkOf = (item: unknown): EventPolicyMark | undefined => {
  if (typeof item !== 'object' || item === null) return undefined
  const mark = (item as { policy?: unknown }).policy
  if (typeof mark !== 'object' || mark === null) return undefined
  const input = fieldOf((mark as { input?: unknown }).input)
  const result = fieldOf((mark as { result?: unknown }).result)
  if (input === undefined && result === undefined) return undefined
  return {
    ...(input === undefined ? {} : { input }),
    ...(result === undefined ? {} : { result }),
  }
}

type InputChoice = { kind: 'keep' } | { kind: 'withheld' } | { kind: 'summary'; value: unknown }

const inputChoiceOf = (args: {
  include: RestoreChatOptions['includeToolInputs']
  call: RestoredToolInput
}): InputChoice => {
  const include = args.include
  if (include === true) return { kind: 'keep' }
  if (include === undefined || include === false) return { kind: 'withheld' }
  const value = include(args.call)
  return value === undefined ? { kind: 'withheld' } : { kind: 'summary', value }
}

const markRow = (row: object, mark: EventPolicyMark): RecordEvent =>
  ({ ...row, policy: mark }) as unknown as RecordEvent

const markEvent = (event: object, mark: EventPolicyMark): AgentEvent =>
  ({ ...event, policy: mark }) as unknown as AgentEvent

const withheldResultOf = (args: { row: ResultRow; keepError: boolean }): RecordEvent => {
  const { output: _output, modelText: _modelText, ...rest } = args.row
  return markRow(
    {
      ...rest,
      ...(rest.error === undefined
        ? {}
        : { error: { message: args.keepError ? rest.error.message : WITHHELD_ERROR_TEXT } }),
    },
    { result: 'withheld' },
  )
}

const summarisedResultOf = (args: {
  row: ResultRow
  output: unknown
  error: string | undefined
}): RecordEvent => {
  const { output: _output, modelText: _modelText, ...rest } = args.row
  return markRow(
    {
      ...rest,
      output: args.output,
      ...(args.error === undefined ? {} : { error: { message: args.error } }),
    },
    { result: 'summary' },
  )
}

const resultOf = (args: { row: ResultRow; policy: EventPolicy }): RecordEvent => {
  const { row, policy } = args
  const include = policy.includeToolResults
  const keepError = policy.includeErrorText !== false
  if (include === true) {
    if (keepError || row.error === undefined) return row
    return markRow({ ...row, error: { message: WITHHELD_ERROR_TEXT } }, { result: 'summary' })
  }
  if (include === undefined || include === false) return withheldResultOf({ row, keepError })
  const shown = include({
    callId: String(row.callId),
    toolName: row.name,
    output: row.output,
    ...(row.modelText === undefined ? {} : { modelText: row.modelText }),
    ...(row.error === undefined ? {} : { error: row.error.message }),
  })
  if (shown === undefined) return withheldResultOf({ row, keepError })
  if (row.error !== undefined)
    return summarisedResultOf({
      row,
      output: undefined,
      error: keepError && typeof shown === 'string' ? shown : WITHHELD_ERROR_TEXT,
    })
  return summarisedResultOf({ row, output: shown, error: undefined })
}

const calledOf = (args: { row: CalledRow; policy: EventPolicy }): RecordEvent => {
  const row = args.row
  const choice = inputChoiceOf({
    include: args.policy.includeToolInputs,
    call: { callId: String(row.callId), toolName: row.name, input: row.input },
  })
  if (choice.kind === 'keep') return row
  if (choice.kind === 'withheld') {
    const { input: _input, ...rest } = row
    return markRow(rest, { input: 'withheld' })
  }
  return markRow({ ...row, input: choice.value }, { input: 'summary' })
}

const saidOf = (args: { row: AssistantRow; policy: EventPolicy }): RecordEvent => {
  if (args.policy.includeReasoning === true) return args.row
  const parts = args.row.parts.filter((part) => part.type !== 'reasoning')
  return parts.length === args.row.parts.length ? args.row : { ...args.row, parts }
}

const userSaidOf = (args: { row: SaidRow; policy: EventPolicy }): RecordEvent | undefined => {
  const include = args.policy.includeUserMessages
  if (include === true) return args.row
  if (include === undefined || include === false) return undefined
  return include(userMessageOf({ row: args.row })) === undefined ? undefined : args.row
}

const failedOf = (args: { row: FailedRow; policy: EventPolicy }): RecordEvent =>
  args.policy.includeErrorText === false ? { ...args.row, message: WITHHELD_ERROR_TEXT } : args.row

const policyRowOf = (args: { row: RecordEvent; policy: EventPolicy }): RecordEvent | undefined => {
  const row = args.row
  if (row.type === 'tool-called') return calledOf({ row, policy: args.policy })
  if (row.type === 'tool-result') return resultOf({ row, policy: args.policy })
  if (row.type === 'assistant-said') return saidOf({ row, policy: args.policy })
  if (row.type === 'user-said') return userSaidOf({ row, policy: args.policy })
  if (row.type === 'turn-failed') return failedOf({ row, policy: args.policy })
  return row
}

const outcomeOf = (args: { outcome: TurnOutcome; policy: EventPolicy }): TurnOutcome => {
  const outcome = args.outcome
  if (args.policy.includeErrorText !== false || outcome.status !== ETurnStatus.Failed)
    return outcome
  const { cause: _cause, ...rest } = outcome
  return {
    ...rest,
    cause: undefined,
    message: WITHHELD_ERROR_TEXT,
    ...(outcome.failure === undefined
      ? {}
      : { failure: { ...outcome.failure, message: WITHHELD_ERROR_TEXT } }),
  }
}

const chunkEventsOf = (args: {
  event: Extract<AgentEvent, { type: 'chunk' }>
  policy: EventPolicy
}): AgentEvent[] => {
  const chunk = args.event.chunk
  if (chunk.type === 'tool-input-start' || chunk.type === 'tool-input-delta') {
    return args.policy.includeToolInputs === true ? [args.event] : []
  }
  if (chunk.type === 'tool-input-end')
    return args.policy.includeToolInputs === true ? [args.event] : []
  if (chunk.type === 'tool-call') {
    const choice = inputChoiceOf({
      include: args.policy.includeToolInputs,
      call: { callId: String(chunk.callId), toolName: chunk.name, input: chunk.input },
    })
    if (choice.kind === 'keep') return [args.event]
    if (choice.kind === 'withheld')
      return [
        markEvent({ ...args.event, chunk: { ...chunk, input: undefined } }, { input: 'withheld' }),
      ]
    return [
      markEvent({ ...args.event, chunk: { ...chunk, input: choice.value } }, { input: 'summary' }),
    ]
  }
  if (chunk.type === 'error') {
    if (args.policy.includeErrorText !== false) return [args.event]
    return [{ ...args.event, chunk: { ...chunk, message: WITHHELD_ERROR_TEXT } }]
  }
  if (
    chunk.type === 'reasoning-start' ||
    chunk.type === 'reasoning-delta' ||
    chunk.type === 'reasoning-end'
  )
    return args.policy.includeReasoning === true ? [args.event] : []
  return [args.event]
}

const policyEventOf = (args: { event: AgentEvent; policy: EventPolicy }): AgentEvent[] => {
  const event = args.event
  if (event.type === 'event') {
    const row = policyRowOf({ row: event.event as RecordEvent, policy: args.policy })
    return row === undefined ? [] : [{ ...event, event: row as Event }]
  }
  if (event.type === 'chunk') return chunkEventsOf({ event, policy: args.policy })
  if (event.type === 'tool-output') return args.policy.includeToolResults === true ? [event] : []
  if (event.type === 'turn-end')
    return [{ ...event, outcome: outcomeOf({ outcome: event.outcome, policy: args.policy }) }]
  return [event]
}

/** One transform for a live agent event, applied before it leaves the process. It holds nothing back. */
export const applyEventPolicy = (policy: EventPolicy): AgentEventEgress =>
  Object.assign((event: AgentEvent) => policyEventOf({ event, policy }), { flush: () => [] })

/** Apply the policy to a recorded array of live events, as one egress would. */
export const applyEventPolicyToEvents = (args: {
  events: readonly AgentEvent[]
  policy: EventPolicy
}): AgentEvent[] => {
  const egress = applyEventPolicy(args.policy)
  const converted = args.events.flatMap((event) => egress(event))
  return [...converted, ...egress.flush()]
}

/** Apply the policy to `agent.history()` rows, so a stored replay carries the same safe values. */
export const applyEventPolicyToRows = (args: {
  rows: readonly RecordEvent[]
  policy: EventPolicy
}): RecordEvent[] => {
  const rows: RecordEvent[] = []
  for (const row of args.rows) {
    const converted = policyRowOf({ row, policy: args.policy })
    if (converted !== undefined) rows.push(converted)
  }
  return rows
}
