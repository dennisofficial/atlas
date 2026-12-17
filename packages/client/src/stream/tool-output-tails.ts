import { toCallId, type CallId } from '@dltech/atlas-core'

export const TOOL_OUTPUT_TAIL_CHARACTERS = 60_000

export const NO_TOOL_OUTPUTS: ReadonlyMap<CallId, string> = new Map()

export const appendToolOutput = (args: {
  outputs: ReadonlyMap<CallId, string>
  callId: string
  text: string
}): ReadonlyMap<CallId, string> => {
  if (args.text === '') return args.outputs

  const callId = toCallId(args.callId)
  const text = ((args.outputs.get(callId) ?? '') + args.text).slice(-TOOL_OUTPUT_TAIL_CHARACTERS)
  const next = new Map(args.outputs)
  next.set(callId, text)
  return next
}

const ENDS_TURN: ReadonlySet<string> = new Set(['turn-ended'])

const ENDS_CALL: ReadonlySet<string> = new Set(['tool-result', 'tool-denied'])

const settledCallIds = (events: readonly Record<string, unknown>[]): ReadonlySet<string> => {
  const settled = new Set<string>()
  for (const event of events) {
    if (typeof event['type'] !== 'string' || !ENDS_CALL.has(event['type'])) continue
    const callId = event['callId']
    if (typeof callId === 'string') settled.add(callId)
  }
  return settled
}

export const withoutSettledOutputs = (args: {
  outputs: ReadonlyMap<CallId, string>
  events: readonly Record<string, unknown>[]
}): ReadonlyMap<CallId, string> => {
  const { outputs, events } = args
  if (outputs.size === 0) return outputs
  if (events.some((event) => ENDS_TURN.has(String(event['type'])))) return NO_TOOL_OUTPUTS

  const settled = settledCallIds(events)
  if (settled.size === 0) return outputs

  const kept = new Map(outputs)
  for (const callId of kept.keys()) if (settled.has(callId)) kept.delete(callId)
  return kept.size === outputs.size ? outputs : kept
}
