import {
  ClassifierPort,
  EModelPurpose,
  type ClassifierOutcome,
  type ClassifierStatus,
} from '@dltech/atlas-core'
import { traceModelCall, type TracePort } from '@dltech/atlas-observability'

type ClassifyArgs = Parameters<ClassifierPort['classify']>[0]

export class TracedClassifier extends ClassifierPort {
  private readonly inner: ClassifierPort
  private readonly trace: TracePort | undefined
  private readonly status: ClassifierStatus

  constructor(args: {
    inner: ClassifierPort
    trace: TracePort | undefined
    status: ClassifierStatus
  }) {
    super()
    this.inner = args.inner
    this.trace = args.trace
    this.status = args.status
  }

  classify(args: ClassifyArgs): Promise<ClassifierOutcome> {
    const status = this.status
    if (!status.on) return this.inner.classify(args)
    return traceModelCall({
      trace: this.trace,
      call: {
        purpose: args.purpose ?? EModelPurpose.Classifier,
        ...(args.threadId === undefined ? {} : { threadId: args.threadId }),
      },
      provider: status.provider,
      model: status.model,
      run: async (handle) => {
        const outcome = await this.inner.classify(args)
        if (!outcome.ok) {
          handle.set({ status: outcome.fault })
          return outcome
        }
        if (outcome.model !== status.model) handle.set({ model: outcome.model })
        if (outcome.usage !== undefined) {
          handle.usage({
            inputTokens: outcome.usage.inputTokens,
            ...(outcome.usage.outputTokens === null
              ? {}
              : { outputTokens: outcome.usage.outputTokens }),
          })
        }
        return outcome
      },
    })
  }
}
