import { describe, expect, it } from 'bun:test'

import { ScriptedModel, SequentialIds } from '@dltech/atlas-agent/testing'
import {
  EAgentStatus,
  EClassifierFault,
  ECompactionAnchor,
  ClassifierPort,
  EContextThreadKind,
  EModelPurpose,
  toRunId,
  toThreadId,
  visibleLoopEvents,
  type ClassifierOutcome,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { ELogSeverity, LogPort, type LogEntry } from '@dltech/atlas-observability'

import { AutoSummary } from '../auto-summary'

const THREAD = toThreadId('thread-summary')

const bodiesToEvents = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  bodies.map((body, index) => ({
    ...body,
    id: `${THREAD}:${index + 1}`,
    seq: index + 1,
    threadId: THREAD,
    runId: toRunId('run-1'),
    depth: 0,
    at: `2026-12-28T09:00:0${index}.000Z`,
    epoch: 1,
    prevHash: '',
  })) as RecordEvent[]

const reply = (size: number): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'r'.repeat(size) }],
})

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })

const WINDOW = bodiesToEvents([
  reply(800),
  said('o'.repeat(100)),
  reply(400),
  said('p'.repeat(100)),
  reply(400),
  said('q'.repeat(100)),
])

const SETTINGS = { autoRotateAtPercent: 0, summary: { enabled: true, atTokens: 400_000 } }

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
  warnings(): string[] {
    return this.entries
      .filter((entry) => entry.severity === ELogSeverity.Warn)
      .map((entry) => entry.message)
  }
}

class FakeClassifier extends ClassifierPort {
  readonly calls: { purpose?: EModelPurpose | undefined; questions: readonly string[] }[] = []
  constructor(private readonly outcome: ClassifierOutcome) {
    super()
  }
  async classify(args: {
    state: string
    questions: Record<string, unknown>
    signal: AbortSignal
    purpose?: EModelPurpose | undefined
  }): Promise<ClassifierOutcome> {
    this.calls.push({ purpose: args.purpose, questions: Object.keys(args.questions) })
    return this.outcome
  }
}

type Harness = {
  summary: AutoSummary
  appended: RecordEventBody[]
  log: RecordingLog
  model: ScriptedModel
  classifier?: FakeClassifier | undefined
  setEvents(bodies: RecordEventBody[]): void
  events(): RecordEvent[]
}

const harnessOf = (args: {
  model: ScriptedModel
  classifier?: ClassifierOutcome | undefined
  threadKind?: EContextThreadKind | undefined
  window?: RecordEventBody[] | undefined
  onStep?: (() => void) | undefined
}): Harness => {
  const appended: RecordEventBody[] = []
  let events = bodiesToEvents(args.window ?? WINDOW)
  const log = new RecordingLog()
  const classifier = args.classifier === undefined ? undefined : new FakeClassifier(args.classifier)
  const model = args.model
  const originalStep = model.step
  model.step = async (callArgs) => {
    args.onStep?.()
    return originalStep(callArgs)
  }
  const summary = new AutoSummary({
    record: () => ({
      threadId: THREAD,
      eventCache: () => ({
        visibleRecords: () => events,
        visibleLoopEvents: () => visibleLoopEvents(events),
      }),
      append: async ({ drafts }) => {
        for (const draft of drafts) appended.push(draft as RecordEventBody)
        return []
      },
    }),
    runtime: () => ({
      model,
      rotation: SETTINGS,
      trace: undefined,
      ...(classifier === undefined
        ? {}
        : { classifier, classifierStatus: { on: true, model: 'jev', provider: 'jev' } }),
    }),
    ids: new SequentialIds(),
    threadKind: () => args.threadKind ?? EContextThreadKind.TopLevel,
    log,
  })
  return {
    summary,
    appended,
    log,
    model,
    ...(classifier === undefined ? {} : { classifier }),
    setEvents: (bodies) => {
      events = bodiesToEvents(bodies)
    },
    events: () => events,
  }
}

const reading = { used: 500_000, window: 1_000_000 }

describe('AutoSummary', () => {
  it('writes one automatic summary of the older range when the context is due', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ text: 'the summary' }]) })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toEqual([
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 1,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the summary',
        auto: true,
      },
    ])
    expect(harness.model.requests[0]?.call?.purpose).toBe(EModelPurpose.Summary)
  })

  it('shows the summariser the operator message when the summary covers it', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      window: bodiesToEvents([
        said('ship the parser'),
        reply(2_000),
        {
          type: 'agent-ended',
          agentId: toThreadId('thread-child'),
          agentType: 'Explore',
          intent: 'look',
          status: EAgentStatus.Finished,
          prose: 'found it',
          turns: 1,
          toolCalls: 0,
          relayed: false,
        },
        reply(2_000),
      ]),
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    const sent = JSON.stringify(harness.model.requests[0]?.assembled.messages)
    expect(sent).toContain('Operator: ship the parser')
  })

  it('does nothing below the threshold', async () => {
    const harness = harnessOf({ model: new ScriptedModel([]) })

    await harness.summary.settle({ used: 399_999, window: 1_000_000 })
    await harness.summary.wait()

    expect(harness.appended).toEqual([])
  })

  it('does not summarise again until the agent has said something new', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ text: 'the summary' }]) })

    harness.setEvents([
      ...WINDOW.map(toBody),
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'what happened',
        auto: true,
      },
    ])
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toEqual([])
    expect(harness.model.requests).toEqual([])
  })

  it('never summarises a sub-agent', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([]),
      threadKind: EContextThreadKind.SubAgent,
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toEqual([])
  })

  it('runs one summary at a time', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ text: 'the summary' }]) })

    harness.summary.start(reading)
    harness.summary.start(reading)
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toHaveLength(1)
  })

  it('drops the summary when a rotation landed while it was written', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => {
        harness.setEvents([...WINDOW.map(toBody), { type: 'rotated', handoff: 'the brief' }])
      },
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toEqual([])
  })

  it('asks the classifier which point to split at and uses its answer', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      classifier: {
        ok: true,
        model: 'jev',
        answers: {
          start_2: { noul: 0.1 },
          settled_2: { noul: 0.1 },
          start_4: { noul: 0.9 },
          settled_4: { noul: 0.9 },
        },
      },
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.classifier?.calls[0]?.purpose).toBe(EModelPurpose.SummarySplit)
    expect(harness.classifier?.calls[0]?.questions).toContain('start_4')
    expect(harness.appended[0]).toMatchObject({ fromSeq: 1, throughSeq: 2 })
  })

  it('falls back to the point nearest the middle when the classifier fails', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      classifier: { ok: false, fault: EClassifierFault.Unavailable, detail: 'off' },
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended[0]).toMatchObject({ fromSeq: 1, throughSeq: 1 })
  })

  it('leaves the history alone and waits for growth when the model fails', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ throws: new Error('boom') }]),
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()
    await harness.summary.settle({ used: 510_000, window: 1_000_000 })

    expect(harness.appended).toEqual([])
    expect(harness.log.warnings()).toContain(
      'the automatic summary failed, so the history stays as it is',
    )
    expect(harness.model.requests).toHaveLength(1)
  })
})

const toBody = (event: RecordEvent): RecordEventBody => {
  const {
    id: _id,
    seq: _seq,
    threadId: _thread,
    runId: _run,
    depth: _depth,
    at: _at,
    epoch: _epoch,
    prevHash: _hash,
    ...body
  } = event
  return body as RecordEventBody
}
