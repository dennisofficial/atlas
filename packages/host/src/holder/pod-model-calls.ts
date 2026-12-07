import { traceModelCall, type TracePort } from '@dltech/atlas-observability'
import type { PodModelCalls } from '@dltech/atlas-plugin-sdk'

export const podModelCallsOf = (trace: TracePort | undefined): PodModelCalls => ({
  traced: (args) =>
    traceModelCall({
      trace,
      call: args.call,
      provider: args.provider,
      model: args.model,
      run: (handle) => args.run((usage) => handle.usage(usage)),
    }),
})
