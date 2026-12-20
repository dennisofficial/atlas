import type { EventBody, RecordEvent, RunFailure } from '@dltech/atlas-core'

import { allowedFieldsOf, ENVELOPE_FIELDS, USER_CONTENT_FIELDS } from './event-policy-fields'
import { WITHHELD_ERROR_TEXT, type EventPolicy, type EventPolicyMark } from './event-policy-types'
import { userMessageOf } from './vercel/user-messages'

type Body = { type: string }

type Out = Record<string, unknown>

type CalledRow = Extract<EventBody, { type: 'tool-called' }>
type ResultRow = Extract<EventBody, { type: 'tool-result' }>
type SaidRow = Extract<EventBody, { type: 'user-said' }>
type AssistantRow = Extract<EventBody, { type: 'assistant-said' }>
type ToolFailedRow = Extract<EventBody, { type: 'turn-failed' }>
type RunFailedRow = Extract<EventBody, { type: 'run-failed' }>
type EndedRow = Extract<EventBody, { type: 'agent-ended' }>
type AnsweredRow = Extract<EventBody, { type: 'approval-answered' }>
type ParkedRow = Extract<EventBody, { type: 'tool-parked' }>
type PostedRow = Extract<RecordEvent, { type: 'input-posted' }>

type InputChoice = { kind: 'keep' } | { kind: 'withheld' } | { kind: 'summary'; value: unknown }

const keptOf = (source: object, keys: readonly string[]): Out => {
  const record = source as Record<string, unknown>
  const kept: Out = {}
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined) kept[key] = value
  }
  return kept
}

const markedOf = (args: { row: Out; mark: EventPolicyMark; add?: Out }): Out => ({
  ...args.row,
  ...args.add,
  policy: args.mark,
})

const inputChoiceOf = (args: {
  include: EventPolicy['includeToolInputs']
  call: { callId: string; toolName: string; input: unknown }
}): InputChoice => {
  const include = args.include
  if (include === true) return { kind: 'keep' }
  if (include === undefined || include === false) return { kind: 'withheld' }
  const value = include(args.call)
  return value === undefined ? { kind: 'withheld' } : { kind: 'summary', value }
}

/** A failure keeps its kind and provider facts; its message follows `includeErrorText`. */
export const failureOf = (args: { failure: RunFailure; keepText: boolean }): RunFailure => {
  const failure = args.failure
  return {
    kind: failure.kind,
    message: args.keepText ? failure.message : WITHHELD_ERROR_TEXT,
    ...(failure.statusCode === undefined ? {} : { statusCode: failure.statusCode }),
    ...(failure.providerCode === undefined ? {} : { providerCode: failure.providerCode }),
    ...(failure.providerId === undefined ? {} : { providerId: failure.providerId }),
    ...(failure.modelId === undefined ? {} : { modelId: failure.modelId }),
    ...(failure.accountId === undefined ? {} : { accountId: failure.accountId }),
    ...(failure.retryAt === undefined ? {} : { retryAt: failure.retryAt }),
    ...(failure.resetAt === undefined ? {} : { resetAt: failure.resetAt }),
  }
}

const calledOf = (args: { row: CalledRow; kept: Out; policy: EventPolicy }): Out => {
  const choice = inputChoiceOf({
    include: args.policy.includeToolInputs,
    call: { callId: String(args.row.callId), toolName: args.row.name, input: args.row.input },
  })
  if (choice.kind === 'keep')
    return args.row.input === undefined ? args.kept : { ...args.kept, input: args.row.input }
  if (choice.kind === 'withheld') return markedOf({ row: args.kept, mark: { input: 'withheld' } })
  return markedOf({ row: args.kept, mark: { input: 'summary' }, add: { input: choice.value } })
}

const errorFieldsOf = (args: { row: ResultRow; keepText: boolean }): Out =>
  args.row.error === undefined
    ? {}
    : { error: { message: args.keepText ? args.row.error.message : WITHHELD_ERROR_TEXT } }

const outputFieldsOf = (row: ResultRow): Out => ({
  ...(row.output === undefined ? {} : { output: row.output }),
  ...(row.modelText === undefined ? {} : { modelText: row.modelText }),
})

const resultOf = (args: { row: ResultRow; kept: Out; policy: EventPolicy }): Out => {
  const include = args.policy.includeToolResults
  const keepText = args.policy.includeErrorText !== false
  const error = errorFieldsOf({ row: args.row, keepText })
  if (include === true) return { ...args.kept, ...error, ...outputFieldsOf(args.row) }
  if (include === undefined || include === false)
    return markedOf({ row: { ...args.kept, ...error }, mark: { result: 'withheld' } })
  const shown = include({
    callId: String(args.row.callId),
    toolName: args.row.name,
    output: args.row.output,
    ...(args.row.modelText === undefined ? {} : { modelText: args.row.modelText }),
    ...(args.row.error === undefined ? {} : { error: args.row.error.message }),
  })
  if (shown === undefined)
    return markedOf({ row: { ...args.kept, ...error }, mark: { result: 'withheld' } })
  if (args.row.error !== undefined)
    return markedOf({
      row: args.kept,
      mark: { result: 'summary' },
      add: {
        error: { message: keepText && typeof shown === 'string' ? shown : WITHHELD_ERROR_TEXT },
      },
    })
  return markedOf({ row: args.kept, mark: { result: 'summary' }, add: { output: shown } })
}

const partsOf = (args: { row: AssistantRow; policy: EventPolicy }): Out => ({
  parts: args.row.parts.filter(
    (part) =>
      part.type === 'text' || (part.type === 'reasoning' && args.policy.includeReasoning === true),
  ),
})

const assistantOf = (args: { row: AssistantRow; kept: Out; policy: EventPolicy }): Out => ({
  ...args.kept,
  ...partsOf({ row: args.row, policy: args.policy }),
})

const userSaidOf = (args: { row: SaidRow; kept: Out; policy: EventPolicy }): Out | undefined => {
  const include = args.policy.includeUserMessages
  if (include === true) return { ...args.kept, ...keptOf(args.row, USER_CONTENT_FIELDS) }
  if (include === undefined || include === false) return undefined
  const part = include(userMessageOf({ row: args.row as SaidRow & { id: string; at: string } }))
  if (part === undefined) return undefined
  return markedOf({ row: { ...args.kept, text: '' }, mark: { userMessage: 'summary', part } })
}

const toolFailedOf = (args: { row: ToolFailedRow; kept: Out; policy: EventPolicy }): Out =>
  args.policy.includeErrorText === false
    ? { ...args.kept, message: WITHHELD_ERROR_TEXT }
    : { ...args.kept, message: args.row.message }

const runFailedOf = (args: { row: RunFailedRow; kept: Out; policy: EventPolicy }): Out => ({
  ...args.kept,
  failure: failureOf({
    failure: args.row.failure,
    keepText: args.policy.includeErrorText !== false,
  }),
})

const endedOf = (args: { row: EndedRow; kept: Out; policy: EventPolicy }): Out => {
  const keepText = args.policy.includeErrorText !== false
  return {
    ...args.kept,
    ...(args.row.failureCause === undefined
      ? {}
      : { failureCause: keepText ? args.row.failureCause : WITHHELD_ERROR_TEXT }),
    ...(args.row.failure === undefined
      ? {}
      : { failure: failureOf({ failure: args.row.failure, keepText }) }),
  }
}

const answeredOf = (args: { row: AnsweredRow; kept: Out; policy: EventPolicy }): Out =>
  args.policy.includeToolInputs === true && args.row.editedInput !== undefined
    ? { ...args.kept, editedInput: args.row.editedInput }
    : args.kept

const parkedOf = (args: { row: ParkedRow; kept: Out; policy: EventPolicy }): Out =>
  args.policy.includeToolInputs === true && args.row.request !== undefined
    ? { ...args.kept, request: args.row.request }
    : args.kept

const postedOf = (args: { row: PostedRow; kept: Out; policy: EventPolicy }): Out => {
  if (args.row.event === undefined) return args.kept
  const nested = policyBodyOf({ body: args.row.event, policy: args.policy })
  return nested === undefined ? args.kept : { ...args.kept, event: nested }
}

/** Rebuild one event body from its allowlisted fields, then from the policy's approved values. */
export const policyBodyOf = (args: { body: Body; policy: EventPolicy }): Out | undefined => {
  const { body, policy } = args
  const kept = { type: body.type, ...keptOf(body, allowedFieldsOf(body.type)) }
  switch (body.type) {
    case 'tool-called':
      return calledOf({ row: body as CalledRow, kept, policy })
    case 'tool-result':
      return resultOf({ row: body as ResultRow, kept, policy })
    case 'assistant-said':
      return assistantOf({ row: body as AssistantRow, kept, policy })
    case 'user-said':
      return userSaidOf({ row: body as SaidRow, kept, policy })
    case 'turn-failed':
      return toolFailedOf({ row: body as ToolFailedRow, kept, policy })
    case 'run-failed':
      return runFailedOf({ row: body as RunFailedRow, kept, policy })
    case 'agent-ended':
      return endedOf({ row: body as EndedRow, kept, policy })
    case 'approval-answered':
      return answeredOf({ row: body as AnsweredRow, kept, policy })
    case 'tool-parked':
      return parkedOf({ row: body as ParkedRow, kept, policy })
    case 'input-posted':
      return postedOf({ row: body as PostedRow, kept, policy })
    default:
      return kept
  }
}

/** Rebuild one stored row: the stamp it was written with, then the policy-approved body. */
export const policyRowOf = (args: {
  row: RecordEvent
  policy: EventPolicy
}): RecordEvent | undefined => {
  const body = policyBodyOf({ body: args.row, policy: args.policy })
  if (body === undefined) return undefined
  return { ...keptOf(args.row, ENVELOPE_FIELDS), ...body } as unknown as RecordEvent
}
