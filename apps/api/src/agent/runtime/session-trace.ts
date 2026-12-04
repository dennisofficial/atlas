import { ScopedTracer, type TracePort } from '@dltech/atlas-observability'

export const sessionTraceOf = (args: {
  traceFor: ((distinctId: string) => TracePort) | undefined
  userId: string
  sessionId: string
}): TracePort | undefined => {
  const inner = args.traceFor?.(args.userId)
  if (inner === undefined) return undefined
  return new ScopedTracer({ inner, fields: { sessionId: args.sessionId } })
}
