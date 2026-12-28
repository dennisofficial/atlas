import { describe, expect, it } from 'bun:test'
import { getEventListeners } from 'node:events'

import { ScriptedModel, SequentialIds } from '@dltech/atlas-agent/testing'
import {
  EAgentStatus,
  bandPointsOf,
  EClassifierFault,
  ECompactionAnchor,
  ClassifierPort,
  EContextThreadKind,
  EModelPurpose,
  scoredSplitOf,
  splitBatchesOf,
  splitRangeOf,
  splitWindowOf,
  stepVisibility,
  toRunId,
  toCallId,
  toThreadId,
  visibleLoopEvents,
  type ClassifierOutcome,
  type Event,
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

const WINDOW_BODIES: readonly RecordEventBody[] = [
  reply(800),
  said('o'.repeat(100)),
  reply(400),
  said('p'.repeat(100)),
  reply(400),
  said('q'.repeat(100)),
]

const WINDOW = bodiesToEvents(WINDOW_BODIES)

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
  infos(): string[] {
    return this.entries
      .filter((entry) => entry.severity === ELogSeverity.Info)
      .map((entry) => entry.message)
  }
}

class FakeClassifier extends ClassifierPort {
  readonly calls: { purpose?: EModelPurpose | undefined; questions: readonly string[] }[] = []
  private readonly outcomes: readonly ClassifierOutcome[]
  private index = 0
  constructor(outcomes: ClassifierOutcome | readonly ClassifierOutcome[]) {
    super()
    this.outcomes = Array.isArray(outcomes) ? outcomes : [outcomes]
  }
  async classify(args: {
    state: string
    questions: Record<string, unknown>
    signal: AbortSignal
    purpose?: EModelPurpose | undefined
  }): Promise<ClassifierOutcome> {
    this.calls.push({ purpose: args.purpose, questions: Object.keys(args.questions) })
    const outcome = this.outcomes[this.index] ?? this.outcomes.at(-1)
    this.index += 1
    if (outcome === undefined) throw new Error('no classifier outcome')
    return outcome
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
  classifier?: ClassifierOutcome | readonly ClassifierOutcome[] | undefined
  threadKind?: EContextThreadKind | undefined
  window?: RecordEventBody[] | undefined
  onStep?: (() => Promise<void> | void) | undefined
  onSettled?: (() => void) | undefined
}): Harness => {
  const appended: RecordEventBody[] = []
  let events = bodiesToEvents(args.window ?? WINDOW)
  const log = new RecordingLog()
  const classifier = args.classifier === undefined ? undefined : new FakeClassifier(args.classifier)
  const model = args.model
  const originalStep = model.step
  model.step = async (callArgs) => {
    await args.onStep?.()
    return originalStep(callArgs)
  }
  const summary = new AutoSummary({
    record: () => ({
      threadId: THREAD,
      eventCache: () => ({
        visibleRecords: () => events,
        visibleLoopEvents: () => visibleLoopEvents(events),
        windowEvents: () => events,
        hostState: () => ({ visibility: events.reduce(stepVisibility, { spans: [] }) }),
        ready: async () => undefined,
      }),
      append: async ({ drafts, stillValid }) => {
        if (stillValid !== undefined && !(await stillValid())) return []
        for (const draft of drafts) appended.push(draft as RecordEventBody)
        return drafts as unknown as Event[]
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
    ...(args.onSettled === undefined ? {} : { settled: args.onSettled }),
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

    expect(harness.appended).toHaveLength(1)
    expect(harness.appended[0]).toMatchObject({
      type: 'history-summarised',
      fromSeq: 1,
      throughSeq: 1,
      anchor: ECompactionAnchor.Prefix,
      auto: true,
    })
    const text =
      harness.appended[0]?.type === 'history-summarised' ? harness.appended[0].summary : ''
    expect(text).toContain('the summary')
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

  it('does not show the summariser a message that a rewind removed', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      window: [
        said('the request'),
        said('the rewound message'),
        { type: 'history-rewound', toSeq: 1 },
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
      ],
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    const sent = JSON.stringify(harness.model.requests[0]?.assembled.messages)
    expect(sent).toContain('Operator: the request')
    expect(sent).not.toContain('the rewound message')
  })

  it('starts nothing after it is abandoned for an archive', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ text: 'the summary' }]) })

    await harness.summary.abandon()
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.model.requests).toHaveLength(0)
    expect(harness.appended).toEqual([])
    expect(harness.summary.running()).toBe(false)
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

  it('counts a tool call after the summary as work that makes the meter fresh', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ text: 'the summary' }]) })
    const summarised: RecordEventBody = {
      type: 'history-summarised',
      fromSeq: 1,
      throughSeq: 2,
      anchor: ECompactionAnchor.Prefix,
      summary: 'what happened',
      auto: true,
    }

    harness.setEvents([...WINDOW.map(toBody), summarised])
    await harness.summary.settle(reading)
    await harness.summary.wait()
    expect(harness.appended).toEqual([])

    harness.setEvents([
      ...WINDOW.map(toBody),
      summarised,
      {
        type: 'tool-called',
        name: 'bash',
        ordinal: 0,
        callId: toCallId('call-9'),
        input: { command: 'run' },
      },
    ])
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toHaveLength(1)
  })

  it('logs why it found no usable split and waits for the context to grow', async () => {
    const harness = harnessOf({ model: new ScriptedModel([]) })
    harness.setEvents([
      {
        type: 'tool-called',
        name: 'bash',
        ordinal: 0,
        callId: toCallId('call-only'),
        input: { command: 'run' },
      },
    ])

    await harness.summary.settle(reading)
    await harness.summary.wait()
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.model.requests).toEqual([])
    expect(
      harness.log.infos().filter((message) => message.includes('found no usable split')),
    ).toHaveLength(1)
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

  it('keeps the operator exchange word for word in a second summary in a row', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the second summary' }]),
      classifier: {
        ok: true,
        model: 'jev',
        answers: {
          start_9: { noul: 0.9 },
          settled_9: { noul: 0.9 },
          start_8: { noul: 0.1 },
          settled_8: { noul: 0.1 },
        },
      },
      window: [
        reply(300),
        said('1. Yes 2. Do it'),
        reply(200),
        reply(200),
        reply(200),
        reply(200),
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 3,
          anchor: ECompactionAnchor.Prefix,
          summary: 'the first summary',
          auto: true,
        },
        reply(200),
        reply(200),
        reply(200),
        reply(200),
      ],
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    const appended = harness.appended[0]
    expect(appended).toMatchObject({ fromSeq: 4, throughSeq: 7 })
    const text = appended?.type === 'history-summarised' ? appended.summary : ''
    expect(text).toContain('the second summary')
    expect(text).toContain('Operator: 1. Yes 2. Do it')
    expect(text).toContain(`Atlas: ${'r'.repeat(300)}`)
    expect(appended?.type === 'history-summarised' ? appended.throughSeq : 0).toBeLessThan(8)
  })

  it('spans an earlier summary without showing it to the summariser again', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      window: [
        said('the first request'),
        reply(2_000),
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 1,
          anchor: ECompactionAnchor.Prefix,
          summary: 'the first summary',
          auto: true,
        },
        reply(2_000),
        said('a'),
        reply(2_000),
        said('b'),
        reply(2_000),
        said('c'),
        reply(2_000),
        said('the current request'),
        reply(2_000),
      ],
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    const appended = harness.appended[0]
    expect(appended).toMatchObject({ fromSeq: 2 })
    expect(appended?.type === 'history-summarised' ? appended.throughSeq : 0).toBeGreaterThan(3)
    const sent = JSON.stringify(harness.model.requests[0]?.assembled.messages)
    expect(sent).not.toContain('the first summary')
    expect(sent).toContain('Operator: a')
  })

  it('fits the transcript to the window without failing the summary', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      window: [
        said('the request'),
        {
          type: 'tool-result',
          name: 'read',
          callId: toCallId('call-1'),
          output: 'x'.repeat(40_000),
        },
        reply(30_000),
        reply(30_000),
      ],
    })

    await harness.summary.settle({ used: 9_000, window: 12_000 })
    await harness.summary.wait()

    expect(harness.appended).toHaveLength(1)
    const sent = JSON.stringify(harness.model.requests[0]?.assembled.messages)
    expect(sent).not.toContain('x'.repeat(20_000))
    expect(sent.length).toBeLessThanOrEqual(17_000)
  })

  it('says a summary landed when the wait let one through', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
    })

    harness.summary.start({ used: 720_000, window: 1_000_000 })
    expect(harness.summary.running()).toBe(true)
    const waited = harness.summary.beforeStep({
      reading: { used: 950_000, window: 1_000_000 },
      wait: true,
    })
    release()

    expect(await waited).toBe(true)
    expect(harness.appended).toHaveLength(1)
  })

  it('does not wait again for the same step after a summary landed', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
    })

    harness.summary.start({ used: 720_000, window: 1_000_000 })

    expect(
      await harness.summary.beforeStep({
        reading: { used: 950_000, window: 1_000_000 },
        wait: false,
      }),
    ).toBe(false)

    release()
    await harness.summary.wait()
  })

  it('lets the step go on when the summary fails while the request is nearly full', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ throws: new Error('off') }]) })

    const waited = harness.summary.beforeStep({
      reading: { used: 950_000, window: 1_000_000 },
      wait: true,
    })

    expect(await waited).toBe(false)
    expect(harness.appended).toEqual([])
    expect(harness.summary.running()).toBe(false)
  })

  it('reports that it is running until the summary lands, then says so', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    let settled = 0
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
      onSettled: () => {
        settled += 1
      },
    })

    await harness.summary.settle(reading)
    expect(harness.summary.running()).toBe(true)
    expect(settled).toBe(0)
    release()
    await harness.summary.wait()

    expect(harness.summary.running()).toBe(false)
    expect(settled).toBe(1)
  })

  it('abandons the summary without appending when the host hands off', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
    })

    await harness.summary.settle(reading)
    const abandoning = harness.summary.abandon()
    release()
    await abandoning

    expect(harness.appended).toEqual([])
    expect(harness.summary.running()).toBe(false)
    expect(harness.log.warnings()).toEqual([])
  })

  it('keeps a background summary running when the operator stops the turn', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
    })
    const stop = new AbortController()

    await harness.summary.beforeStep({ reading, signal: stop.signal })
    stop.abort()
    release()
    await harness.summary.wait()

    expect(harness.appended).toHaveLength(1)
  })

  it('releases the nearly-full wait on Stop without ending the summary', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
    })
    const stop = new AbortController()
    let released = false
    const waiting = harness.summary
      .beforeStep({ reading: { used: 950_000, window: 1_000_000 }, signal: stop.signal })
      .then(() => {
        released = true
      })

    await Promise.resolve()
    expect(released).toBe(false)
    stop.abort()
    await waiting
    expect(harness.appended).toEqual([])

    release()
    await harness.summary.wait()
    expect(harness.appended).toHaveLength(1)
  })

  it('does not wait when the Stop signal has already fired', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((settle) => {
      release = settle
    })
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      onStep: () => gate,
    })
    const stop = new AbortController()
    stop.abort()

    const waited = await Promise.race([
      harness.summary.beforeStep({
        reading: { used: 950_000, window: 1_000_000 },
        signal: stop.signal,
      }),
      Bun.sleep(50).then(() => 'still waiting'),
    ])

    expect(waited).toBe(false)
    release()
    await harness.summary.wait()
  })

  it('removes its Stop listener when the wait ends', async () => {
    const harness = harnessOf({ model: new ScriptedModel([{ text: 'the summary' }]) })
    const stop = new AbortController()
    const before = getEventListeners(stop.signal, 'abort').length

    await harness.summary.settle(reading)
    await harness.summary.wait()
    await harness.summary.beforeStep({
      reading: { used: 950_000, window: 1_000_000 },
      signal: stop.signal,
    })

    expect(getEventListeners(stop.signal, 'abort')).toHaveLength(before)
  })

  it('counts a provider error named AbortError as a failure', async () => {
    const aborted = new Error('the provider aborted the request')
    aborted.name = 'AbortError'
    const harness = harnessOf({
      model: new ScriptedModel([{ throws: aborted }, { text: 'the summary' }]),
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.model.requests).toHaveLength(1)
    expect(harness.log.warnings()).toContain(
      'the automatic summary failed, so the history stays as it is',
    )
  })

  it('keeps the scores of the batches that answered when one batch fails twice', async () => {
    const windowBodies = Array.from({ length: 24 }, () => reply(200))
    const records = bodiesToEvents(windowBodies)
    const splitWindow = splitWindowOf(records)
    const second = splitBatchesOf(bandPointsOf(splitWindow.points))[1] ?? []
    const values = Object.fromEntries(
      second.flatMap((point) => [
        [`start_${point.seq}`, 0.5],
        [`settled_${point.seq}`, 0.5],
      ]),
    )
    const answers = Object.fromEntries(Object.keys(values).map((name) => [name, { noul: 0.5 }]))
    const harness = harnessOf({
      model: new ScriptedModel([{ text: 'the summary' }]),
      window: windowBodies,
      classifier: [
        { ok: false, fault: EClassifierFault.Unavailable, detail: 'first batch off' },
        { ok: false, fault: EClassifierFault.Unavailable, detail: 'first batch off' },
        { ok: true, model: 'jev', answers },
      ],
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.classifier?.calls).toHaveLength(3)
    expect(harness.log.warnings()).toContain(
      'a split batch failed twice, so its points could not be scored',
    )
    const choice = scoredSplitOf({ points: splitWindow.points, scores: values })
    const range =
      choice === undefined
        ? undefined
        : splitRangeOf({
            events: visibleLoopEvents(records),
            window: splitWindow,
            splitSeq: choice.seq,
          })
    expect(harness.appended[0]).toMatchObject({
      fromSeq: range?.fromSeq,
      throughSeq: range?.throughSeq,
    })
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

  it('summarises again at the same threshold on every cycle', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([
        { text: 'first' },
        { text: 'second' },
        { text: 'third' },
        { text: 'fourth' },
      ]),
    })

    const bodies = [...WINDOW_BODIES]
    for (const reading of [
      { used: 400_000, window: 1_000_000 },
      { used: 300_000, window: 1_000_000 },
      { used: 400_000, window: 1_000_000 },
      { used: 250_000, window: 1_000_000 },
      { used: 401_000, window: 1_000_000 },
      { used: 280_000, window: 1_000_000 },
      { used: 400_000, window: 1_000_000 },
      { used: 240_000, window: 1_000_000 },
      { used: 400_000, window: 1_000_000 },
    ]) {
      harness.setEvents(bodies)
      await harness.summary.settle(reading)
      await harness.summary.wait()
      bodies.push(reply(400))
    }

    expect(harness.appended).toHaveLength(4)
  })

  it('treats an empty answer as a failure and waits for growth before the next try', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ text: '' }, { text: 'the summary' }]),
    })
    const bodies = [...WINDOW_BODIES]

    await harness.summary.settle(reading)
    await harness.summary.wait()
    harness.setEvents([...bodies, reply(400)] as RecordEventBody[])
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toEqual([])
    expect(harness.model.requests).toHaveLength(1)
    expect(harness.log.warnings()).toContain(
      'the model answered with an empty summary, so the history stays as it is',
    )

    harness.setEvents([...bodies, reply(400), reply(400)])
    await harness.summary.settle({ used: 550_000, window: 1_000_000 })
    await harness.summary.wait()

    expect(harness.appended).toHaveLength(1)
  })

  it('clears a failure once the reading falls below the threshold', async () => {
    const harness = harnessOf({
      model: new ScriptedModel([{ throws: new Error('boom') }, { text: 'the summary' }]),
    })

    await harness.summary.settle(reading)
    await harness.summary.wait()
    await harness.summary.settle({ used: 300_000, window: 1_000_000 })
    await harness.summary.wait()
    await harness.summary.settle(reading)
    await harness.summary.wait()

    expect(harness.appended).toHaveLength(1)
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
