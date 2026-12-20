import type { EventDraft, RecordEvent } from '@dltech/atlas-core'

import { allowedFieldsOf, ENVELOPE_FIELDS } from './event-policy-fields'
import { noRedaction, redactText, redactValue, type Redact, type RedactKind } from './redact'

type Body = EventDraft | RecordEvent

type RedactBodyOptions = {
  /** Leave the operational tool call input raw, because the loop replays it after a restart. */
  keepToolInput?: boolean | undefined
}

const NEVER_REDACTED: ReadonlySet<string> = new Set(['type', ...ENVELOPE_FIELDS])

const recordOf = (value: unknown): Record<string, unknown> => value as Record<string, unknown>

/** The fields the event-policy table names, plus every own payload field, so no kind can skip one. */
const keysOf = (body: Record<string, unknown>): readonly string[] =>
  [...new Set([...allowedFieldsOf(String(body['type'])), ...Object.keys(body)])].filter(
    (key) => !NEVER_REDACTED.has(key),
  )

const kindOf = (args: { type: string; key: string }): RedactKind => {
  if (args.type === 'tool-called' && args.key === 'input') return 'tool-input'
  if (args.type === 'tool-result' && args.key === 'output') return 'tool-output'
  if (args.type === 'tool-parked' && args.key === 'request') return 'tool-input'
  return 'text'
}

const redactedPartsOf = (value: unknown, redact: Redact): unknown => {
  if (!Array.isArray(value)) return value
  return value.map((part) => {
    if (typeof part !== 'object' || part === null) return part
    const record = part as Record<string, unknown>
    return redactValue({
      redact,
      value: record,
      kind: record['type'] === 'reasoning' ? 'reasoning' : 'text',
    })
  })
}

const redactedFieldOf = (args: {
  body: Record<string, unknown>
  key: string
  value: unknown
  redact: Redact
  options: RedactBodyOptions
}): unknown => {
  const type = String(args.body['type'])
  if (type === 'tool-called' && args.key === 'input' && args.options.keepToolInput === true)
    return args.value
  if (type === 'assistant-said' && args.key === 'parts')
    return redactedPartsOf(args.value, args.redact)
  return redactValue({
    redact: args.redact,
    value: args.value,
    kind: kindOf({ type, key: args.key }),
    ...(typeof args.body['name'] === 'string' ? { toolName: args.body['name'] } : {}),
  })
}

const redactedBodyOf = (args: { body: Body; redact: Redact; options: RedactBodyOptions }): Body => {
  if (args.body.type === 'tool-called' && args.options.keepToolInput === true) return args.body
  const source = recordOf(args.body)
  const out: Record<string, unknown> = { ...source }
  for (const key of keysOf(source)) {
    const value = source[key]
    if (value === undefined) continue
    out[key] = redactedFieldOf({
      body: source,
      key,
      value,
      redact: args.redact,
      options: args.options,
    })
  }
  return out as unknown as Body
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
      ? {
          ...row,
          name: redactText(redact, row.name),
          input: redactValue({ redact, value: row.input, kind: 'tool-input', toolName: row.name }),
        }
      : row,
  )
}
