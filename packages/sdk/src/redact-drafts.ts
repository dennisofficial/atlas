import type { EventDraft } from '@dltech/atlas-core'

import { noRedaction, type Redact } from './redact'

const textOf = (value: unknown, redact: Redact, kind: 'text' | 'reasoning'): string => {
  const redacted = redact(value, { kind })
  return typeof redacted === 'string' ? redacted : String(value)
}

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

const redactDraft = (draft: EventDraft, redact: Redact): EventDraft => {
  if (redact === noRedaction) return draft
  if (draft.type === 'user-said') {
    return { ...draft, text: textOf(draft.text, redact, 'text') }
  }
  if (draft.type === 'assistant-said') {
    return { ...draft, parts: redactParts(draft.parts, redact) as typeof draft.parts }
  }
  if (draft.type === 'tool-called') {
    return { ...draft, input: redact(draft.input, { kind: 'tool-input', toolName: draft.name }) }
  }
  if (draft.type === 'tool-result') {
    return {
      ...draft,
      output: redact(draft.output, { kind: 'tool-output', toolName: draft.name }),
      ...(draft.modelText === undefined
        ? {}
        : { modelText: textOf(draft.modelText, redact, 'text') }),
    }
  }
  return draft
}

/** Apply a redactor to every stored field that can hold a secret. */
export const redactedDrafts = (args: {
  drafts: readonly EventDraft[]
  redact: Redact | undefined
}): readonly EventDraft[] => {
  const redact = args.redact ?? noRedaction
  if (redact === noRedaction) return args.drafts
  return args.drafts.map((draft) => redactDraft(draft, redact))
}
