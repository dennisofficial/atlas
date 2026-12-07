import {
  EFailover,
  EModelPurpose,
  ModelPort,
  requestHashesOf,
  requestSizeOf,
  type ChunkFilter,
  type ChunkType,
  type FailoverArgs,
  type FailoverResult,
  type ModelStepResult,
  type ModelTraits,
} from '@dltech/atlas-core'
import {
  ESpanMark,
  ESpanSpeed,
  traceModelCall,
  usageFieldsOf,
  type SpanFields,
  type SpanHandle,
  type TracePort,
} from '@dltech/atlas-observability'

import { Laps } from './laps'

const REASONING_CHUNKS: ReadonlySet<ChunkType> = new Set(['reasoning-start', 'reasoning-delta'])
const OUTPUT_CHUNKS: ReadonlySet<ChunkType> = new Set([
  'text-start',
  'text-delta',
  'tool-input-start',
  'tool-call',
])

const UNTAGGED_CALL = { purpose: EModelPurpose.Unspecified }

const markingFilter =
  ({ span, inner }: { span: SpanHandle; inner: ChunkFilter | undefined }): ChunkFilter =>
  (chunk) => {
    span.mark(ESpanMark.FirstChunk)
    if (REASONING_CHUNKS.has(chunk.type)) span.mark(ESpanMark.FirstReasoning)
    if (OUTPUT_CHUNKS.has(chunk.type)) span.mark(ESpanMark.FirstOutput)
    return inner === undefined ? chunk : inner(chunk)
  }

const resultFieldsOf = (result: ModelStepResult): SpanFields => ({
  finishReason: result.finishReason,
  toolCalls: result.toolCalls.length,
  ...usageFieldsOf(result.usage),
  speed: result.ranFast === true ? ESpanSpeed.Fast : ESpanSpeed.Standard,
})

/** Records each step as one `model.call` span, tagged with the purpose its caller names. */
export class TracedModel extends ModelPort {
  private readonly inner: ModelPort
  private readonly trace: TracePort

  constructor(args: { inner: ModelPort; trace: TracePort }) {
    super()
    this.inner = args.inner
    this.trace = args.trace
  }

  get identity(): ModelPort['identity'] {
    return this.inner.identity
  }

  override traits(): ModelTraits {
    return this.inner.traits?.() ?? {}
  }

  override failover(args: FailoverArgs): Promise<FailoverResult> {
    return this.inner.failover?.(args) ?? Promise.resolve({ type: EFailover.None })
  }

  step(args: Parameters<ModelPort['step']>[0]): Promise<ModelStepResult> {
    const { id, modelId } = this.inner.identity
    const laps = new Laps()
    return traceModelCall({
      trace: this.trace,
      call: args.call ?? UNTAGGED_CALL,
      provider: id,
      model: modelId,
      fields: {
        auth: this.inner.traits?.().auth,
        sizes: laps.measure('requestSize', () =>
          requestSizeOf({ assembled: args.assembled, tools: args.tools }),
        ),
        hashes: laps.measure('requestHashes', () =>
          requestHashesOf({ assembled: args.assembled, tools: args.tools }),
        ),
        timings: laps.timings(),
      },
      run: async (span) => {
        const result = await this.inner.step({
          ...args,
          onChunk: markingFilter({ span, inner: args.onChunk }),
          onUsage: (usage) => {
            span.usage(usage)
            args.onUsage?.(usage)
          },
        })
        span.set(resultFieldsOf(result))
        return result
      },
    })
  }
}
