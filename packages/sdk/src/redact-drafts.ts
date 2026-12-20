import type { EventDraft, RecordEvent } from '@dltech/atlas-core'

import { noRedaction, type Redact } from './redact'

type Body = EventDraft | RecordEvent

type RedactBodyOptions = {
  /** Leave the operational tool call input raw, because the loop replays it after a restart. */
  keepToolInput?: boolean | undefined
}

const textOf = (value: unknown, redact: Redact, kind: 'text' | 'reasoning'): string => {
  const redacted = redact(value, { kind })
  return typeof redacted === 'string' ? redacted : String(value)
}

const toolInputOf = (args: { input: unknown; toolName: string; redact: Redact }): unknown =>
  args.redact(args.input, { kind: 'tool-input', toolName: args.toolName })

const toolOutputOf = (args: { output: unknown; toolName: string; redact: Redact }): unknown =>
  args.redact(args.output, { kind: 'tool-output', toolName: args.toolName })

const redactParts = (
  parts: readonly { type: string }[],
  redact: Redact,
): readonly { type: string }[] =>
  parts.map((part) => {
    if (part.type === 'text' && 'text' in part) {
      return { ...part, text: textOf(part.text, redact, 'text') }
    }
    if (part.type === 'reasoning' && 'text' in part) {
      return { ...part, text: textOf(part.text, redact, 'reasoning') }
    }
    return part
  })

const redactedBodyOf = (args: { body: Body; redact: Redact; options: RedactBodyOptions }): Body => {
  const { body, redact } = args
  if (body.type === 'user-said') return { ...body, text: textOf(body.text, redact, 'text') }
  if (body.type === 'assistant-said')
    return { ...body, parts: redactParts(body.parts, redact) as typeof body.parts }
  if (body.type === 'tool-called')
    return args.options.keepToolInput === true
      ? body
      : {
          ...body,
          name: textOf(body.name, redact, 'text'),
          input: toolInputOf({ input: body.input, toolName: body.name, redact }),
        }
  if (body.type === 'tool-dispatched') return { ...body, name: textOf(body.name, redact, 'text') }
  if (body.type === 'tool-result')
    return {
      ...body,
      name: textOf(body.name, redact, 'text'),
      output: toolOutputOf({ output: body.output, toolName: body.name, redact }),
      ...(body.modelText === undefined
        ? {}
        : { modelText: textOf(body.modelText, redact, 'text') }),
      ...(body.error === undefined
        ? {}
        : { error: { message: textOf(body.error.message, redact, 'text') } }),
    }
  if (body.type === 'tool-denied')
    return {
      ...body,
      name: textOf(body.name, redact, 'text'),
      reason: textOf(body.reason, redact, 'text'),
    }
  if (body.type === 'approval-requested')
    return { ...body, reason: textOf(body.reason, redact, 'text') }
  if (body.type === 'run-failed')
    return {
      ...body,
      failure: { ...body.failure, message: textOf(body.failure.message, redact, 'text') },
    }
  if (body.type === 'tool-parked')
    return {
      ...body,
      name: textOf(body.name, redact, 'text'),
      ...(body.request === undefined
        ? {}
        : {
            request: redact(body.request, {
              kind: 'tool-input',
              toolName: body.name,
            }) as typeof body.request,
          }),
    }
  return body
}

/** Redact one event body before it is persisted or leaves the process. */
export const redactedBody = <T extends Body>(args: {
  body: T
  redact: Redact | undefined
  keepToolInput?: boolean | undefined
}): T => {
  const redact = args.redact ?? noRedaction
  if (redact === noRedaction) return args.body
  return redactedBodyOf({
    body: args.body,
    redact,
    options: { keepToolInput: args.keepToolInput },
  }) as T
}

/** Apply a redactor to every stored field that can hold a secret. */
export const redactedDrafts = (args: {
  drafts: readonly EventDraft[]
  redact: Redact | undefined
  keepToolInput?: boolean | undefined
}): readonly EventDraft[] => {
  const redact = args.redact ?? noRedaction
  if (redact === noRedaction) return args.drafts
  return args.drafts.map((body) =>
    redactedBodyOf({ body, redact, options: { keepToolInput: args.keepToolInput } }),
  ) as readonly EventDraft[]
}

/** Redact the one field a stored row keeps raw: a tool call's input, which the loop replays. */
export const redactedStoredRows = (args: {
  rows: readonly RecordEvent[]
  redact: Redact | undefined
}): readonly RecordEvent[] => {
  const redact = args.redact ?? noRedaction
  if (redact === noRedaction) return args.rows
  return args.rows.map((row) =>
    row.type === 'tool-called'
      ? { ...row, input: toolInputOf({ input: row.input, toolName: row.name, redact }) }
      : row,
  )
}
