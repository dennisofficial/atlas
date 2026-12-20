import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'

import { type Redact, noRedaction, redactText } from '../redact'
import { redactStreamOf } from '../redact-stream'
import type { TurnSink } from './turn'

type HeldBlock = { kind: 'text' | 'reasoning' | 'tool-input'; id: string }

export type RedactingEmit = {
  emit(part: LanguageModelV4StreamPart): void
  /** Release the text held back by the stream redactor. Call it whenever the stream ends. */
  flush(): void
}

const parsedInput = (input: string): unknown => {
  try {
    return JSON.parse(input) as unknown
  } catch {
    return input
  }
}

const redactedPartOf = (args: {
  part: LanguageModelV4StreamPart
  redact: Redact
  stream: ReturnType<typeof redactStreamOf>
  names: Map<string, string>
}): LanguageModelV4StreamPart[] => {
  const part = args.part
  const redact = args.redact
  if (part.type === 'text-delta' || part.type === 'reasoning-delta') {
    const kind = part.type === 'text-delta' ? 'text' : 'reasoning'
    const text = args.stream.push({ key: `${kind}:${part.id}`, kind, text: part.delta })
    return text === '' ? [] : [{ ...part, delta: text }]
  }
  if (part.type === 'text-end' || part.type === 'reasoning-end') {
    const kind = part.type === 'text-end' ? 'text' : 'reasoning'
    const held = args.stream.flush(`${kind}:${part.id}`)
    const delta: LanguageModelV4StreamPart[] =
      held === ''
        ? []
        : [
            {
              type: part.type === 'text-end' ? 'text-delta' : 'reasoning-delta',
              id: part.id,
              delta: held,
            },
          ]
    return [...delta, part]
  }
  if (part.type === 'tool-input-start') {
    args.names.set(part.id, part.toolName)
    return [{ ...part, toolName: redactText(redact, part.toolName) }]
  }
  if (part.type === 'tool-input-delta') {
    const text = args.stream.push({
      key: `input:${part.id}`,
      kind: 'tool-input',
      text: part.delta,
      toolName: args.names.get(part.id),
    })
    return text === '' ? [] : [{ ...part, delta: text }]
  }
  if (part.type === 'tool-input-end') {
    const held = args.stream.flush(`input:${part.id}`)
    const delta: LanguageModelV4StreamPart[] =
      held === '' ? [] : [{ type: 'tool-input-delta', id: part.id, delta: held }]
    return [...delta, part]
  }
  if (part.type === 'tool-call')
    return [
      {
        ...part,
        toolName: redactText(redact, part.toolName),
        input: JSON.stringify(
          redact(parsedInput(part.input), { kind: 'tool-input', toolName: part.toolName }) ?? {},
        ),
      },
    ]
  if (part.type === 'tool-result') {
    const redacted = redact(part.result, { kind: 'tool-output', toolName: part.toolName })
    return [
      {
        ...part,
        toolName: redactText(redact, part.toolName),
        result: JSON.parse(JSON.stringify(redacted ?? null)) as typeof part.result,
      },
    ]
  }
  if (part.type === 'error')
    return [
      {
        ...part,
        error: new Error(
          String(
            redact(part.error instanceof Error ? part.error.message : String(part.error), {
              kind: 'text',
            }),
          ),
        ),
      },
    ]
  return [part]
}

const heldKeyOf = (part: LanguageModelV4StreamPart): string | undefined => {
  if (part.type === 'text-delta' || part.type === 'text-end') return `text:${part.id}`
  if (part.type === 'reasoning-delta' || part.type === 'reasoning-end')
    return `reasoning:${part.id}`
  if (
    part.type === 'tool-input-start' ||
    part.type === 'tool-input-delta' ||
    part.type === 'tool-input-end'
  )
    return `input:${part.id}`
  return undefined
}

const heldBlockOf = (part: LanguageModelV4StreamPart): HeldBlock | undefined => {
  if (part.type === 'text-delta' || part.type === 'text-start') return { kind: 'text', id: part.id }
  if (part.type === 'reasoning-delta' || part.type === 'reasoning-start')
    return { kind: 'reasoning', id: part.id }
  if (part.type === 'tool-input-start') return { kind: 'tool-input', id: part.id }
  return undefined
}

const releasedPartOf = (args: { held: HeldBlock; text: string }): LanguageModelV4StreamPart => {
  if (args.held.kind === 'tool-input')
    return { type: 'tool-input-delta', id: args.held.id, delta: args.text }
  return {
    type: args.held.kind === 'text' ? 'text-delta' : 'reasoning-delta',
    id: args.held.id,
    delta: args.text,
  }
}

const ended = (part: LanguageModelV4StreamPart): boolean =>
  part.type === 'text-end' || part.type === 'reasoning-end' || part.type === 'tool-input-end'

/** Wrap a stream sink so every part is redacted once and no held tail is lost when the stream ends. */
export const redactingEmitOf = (args: { emit: TurnSink; redact: Redact }): RedactingEmit => {
  if (args.redact === noRedaction) return { emit: args.emit, flush: () => undefined }
  const stream = redactStreamOf(args.redact)
  const names = new Map<string, string>()
  const blocks = new Map<string, HeldBlock>()
  return {
    emit(part) {
      const key = heldKeyOf(part)
      const block = heldBlockOf(part)
      if (key !== undefined && block !== undefined) blocks.set(key, block)
      if (ended(part) && key !== undefined) blocks.delete(key)
      for (const next of redactedPartOf({ part, redact: args.redact, stream, names }))
        args.emit(next)
    },
    flush() {
      for (const [key, held] of blocks) {
        const text = stream.flush(key)
        if (text !== '') args.emit(releasedPartOf({ held, text }))
      }
      blocks.clear()
    },
  }
}
