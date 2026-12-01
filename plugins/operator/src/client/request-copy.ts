import type { OperatorRequestState } from '@dltech/atlas-client/transcript'

export const settledRequestTitleOf = (state: Exclude<OperatorRequestState, 'pending'>): string => {
  switch (state) {
    case 'delivered':
      return 'The operator answered'
    case 'cancelled':
      return 'The operator cancelled the request'
    case 'abandoned':
      return 'The session stopped waiting for your answer'
    case 'expired':
      return 'The request expired'
    case 'failed':
      return "Could not deliver the operator's value"
  }
}

const MACHINE_REASONS: ReadonlySet<string> = new Set(['session'])

const serializedDump = (text: string): boolean => /^[[{]/.test(text)

const candidatesOf = (reason: unknown): readonly string[] => {
  if (typeof reason === 'string') return [reason]
  if (!Array.isArray(reason)) return []
  return reason.flatMap((entry: unknown) => candidatesOf(entry))
}

const humanReasonOf = (reason: unknown): string | undefined => {
  for (const candidate of candidatesOf(reason)) {
    const text = candidate.trim()
    if (text === '' || serializedDump(text) || MACHINE_REASONS.has(text)) continue
    return text
  }
  return undefined
}

export const answerRefusalOf = (args: { status: number | undefined; reason?: unknown }): string => {
  if (args.status === undefined) return 'the agent host could not be reached'
  const reason = humanReasonOf(args.reason)
  if (reason !== undefined) return reason
  if (args.status === 401) return 'this session is not signed in'
  if (args.status === 404) return `this session is unknown to the agent host (${args.status})`
  return `the agent host refused the answer (${args.status})`
}

const grouped = (value: number): string => Intl.NumberFormat('en-US').format(value)

export const answerLengthErrorOf = (args: {
  length: number
  limit: number
}): string | undefined => {
  if (args.length <= args.limit) return undefined
  return `Your answer is ${grouped(args.length)} characters. The limit is ${grouped(args.limit)}. Shorten the answer and try again.`
}
