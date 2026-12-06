import { describe, expect, it } from 'bun:test'

import {
  ClassifierPort,
  EClassifierFault,
  EModelPurpose,
  toThreadId,
  type ClassifierOutcome,
  type ClassifierStatus,
  type ThreadId,
} from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { TracedClassifier } from '../traced-classifier'

class FixedClassifier extends ClassifierPort {
  calls = 0

  constructor(private readonly outcome: ClassifierOutcome) {
    super()
  }

  async classify(): Promise<ClassifierOutcome> {
    this.calls += 1
    return this.outcome
  }
}

const ON: ClassifierStatus = { on: true, model: 'jev-latest', provider: 'jev' }

const classifyWith = async (args: {
  outcome: ClassifierOutcome
  status?: ClassifierStatus
  purpose?: EModelPurpose
  threadId?: ThreadId
}) => {
  const trace = new RecordingTracer()
  const inner = new FixedClassifier(args.outcome)
  const traced = new TracedClassifier({ inner, trace, status: args.status ?? ON })
  const outcome = await traced.classify({
    state: 'the state',
    questions: { danger: { type: 'noul', instructions: 'Is this risky?' } },
    signal: new AbortController().signal,
    ...(args.purpose === undefined ? {} : { purpose: args.purpose }),
    ...(args.threadId === undefined ? {} : { threadId: args.threadId }),
  })
  return { outcome, inner, spans: trace.named(ESpan.ModelCall) }
}

const SUCCESS: ClassifierOutcome = {
  ok: true,
  answers: { danger: { noul: 0.2 } },
  model: 'jev-latest',
  usage: { inputTokens: 120, outputTokens: 7 },
}

describe('TracedClassifier', () => {
  it('records one model.call span with provider, model and tokens of a success', async () => {
    const { outcome, spans } = await classifyWith({ outcome: SUCCESS })

    expect(outcome).toEqual(SUCCESS)
    expect(spans).toHaveLength(1)
    expect(spans[0]?.fields).toMatchObject({
      purpose: EModelPurpose.Classifier,
      provider: 'jev',
      model: 'jev-latest',
      inputTokens: 120,
      outputTokens: 7,
    })
    expect(spans[0]?.ended).toBe(true)
  })

  it('leaves output tokens out when the classifier did not report them', async () => {
    const { spans } = await classifyWith({
      outcome: { ...SUCCESS, usage: { inputTokens: 40, outputTokens: null } },
    })

    expect(spans[0]?.fields.inputTokens).toBe(40)
    expect(spans[0]?.fields.outputTokens).toBeUndefined()
  })

  it('records the fault as the span status', async () => {
    const { outcome, spans } = await classifyWith({
      outcome: { ok: false, fault: EClassifierFault.Rejected, detail: '401' },
    })

    expect(outcome.ok).toBe(false)
    expect(spans[0]?.fields.status).toBe(EClassifierFault.Rejected)
    expect(spans[0]?.fields.inputTokens).toBeUndefined()
  })

  it('tags the span with the purpose and thread the caller gave', async () => {
    const thread = toThreadId('thread-q')
    const { spans } = await classifyWith({
      outcome: SUCCESS,
      purpose: EModelPurpose.QualityReview,
      threadId: thread,
    })

    expect(spans[0]?.fields.purpose).toBe(EModelPurpose.QualityReview)
    expect(spans[0]?.fields.threadId).toBe(thread)
  })

  it('records nothing for a classifier that is off', async () => {
    const { inner, spans } = await classifyWith({
      outcome: { ok: false, fault: EClassifierFault.Unavailable, detail: 'off' },
      status: { on: false, reason: 'off' },
    })

    expect(inner.calls).toBe(1)
    expect(spans).toHaveLength(0)
  })
})
