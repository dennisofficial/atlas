import { envelopeOf, type Envelope } from '../../context/envelope'
import type { EventOfType } from '../../events/envelope'
import type { EventRef } from '../../events/envelope'
import type { ToolCallPart, ToolResultPart } from '../../message/parts'

type Settlement = EventOfType<'tool-result'> | EventOfType<'tool-denied'>

export type SettledCall = { part: ToolResultPart; origin: EventRef }

const NOTHING_TO_SAY = '(no output)'

export const UNSETTLED_CALL = 'This tool call did not complete and returned no result.'

const unrenderable = (output: unknown): string => `(unrenderable ${typeof output} output)`

const readableText = (text: string): string => (text.trim() === '' ? NOTHING_TO_SAY : text)

function wrapEnvelope(args: { text: string; envelope: Envelope }): string {
  const rendered = envelopeOf(args.envelope)
  if (args.envelope.body === '') return `${args.text}${rendered}`
  const at = args.text.indexOf(args.envelope.body)
  if (at < 0) return args.text
  return [args.text.slice(0, at), rendered, args.text.slice(at + args.envelope.body.length)].join(
    '',
  )
}

function wrapFailure(args: { text: string; envelope: Envelope }): string {
  const wrapped = wrapEnvelope(args)
  if (wrapped !== args.text) return wrapped
  const rendered = envelopeOf(args.envelope)
  return args.text === '' ? rendered : `${args.text}\n${rendered}`
}

function envelopeOfEvent(event: Settlement): Envelope | undefined {
  if (event.type !== 'tool-result') return undefined
  if (event.envelopeLane === undefined || event.envelopeBody === undefined) return undefined
  return { lane: event.envelopeLane, source: event.envelopeSource, body: event.envelopeBody }
}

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

export function toolCallPart(event: EventOfType<'tool-called'>, callId: string): ToolCallPart {
  return { type: 'tool-call', toolCallId: callId, toolName: event.name, input: event.input }
}

export function unsettledResult(call: ToolCallPart): ToolResultPart {
  return {
    type: 'tool-result',
    toolCallId: call.toolCallId,
    toolName: call.toolName,
    output: { type: 'error-text', value: UNSETTLED_CALL },
  }
}

function settlementOutput(event: Settlement): ToolResultPart['output'] {
  if (event.type === 'tool-denied') return { type: 'error-text', value: event.reason }
  if (event.error !== undefined) {
    const envelope = envelopeOfEvent(event)
    return {
      type: 'error-text',
      value:
        envelope === undefined
          ? event.error.message
          : wrapFailure({ text: event.error.message, envelope }),
    }
  }
  if (event.modelParts !== undefined && event.modelParts.length > 0) {
    return { type: 'content', value: event.modelParts }
  }
  if (event.modelText !== undefined) {
    const envelope = envelopeOfEvent(event)
    const text =
      envelope === undefined ? event.modelText : wrapEnvelope({ text: event.modelText, envelope })
    return { type: 'text', value: readableText(text) }
  }
  return { type: 'text', value: renderOutput(event.output) }
}

export function toolResultPart(event: Settlement, callId: string): ToolResultPart {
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
