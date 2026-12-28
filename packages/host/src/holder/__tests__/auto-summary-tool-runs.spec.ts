import { describe, expect, it } from 'bun:test'

import { ScriptedModel, SequentialIds } from '@dltech/atlas-agent/testing'
import {
  assemble,
  EContextThreadKind,
  EMPTY_PROMPT,
  EMPTY_VISIBILITY,
  plainPipeline,
  requestSizeOf,
  stepVisibility,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  visibleEvents,
  visibleLoopEvents,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { ELogSeverity, LogPort, type LogEntry } from '@dltech/atlas-observability'

import { AutoSummary } from '../auto-summary'

const THREAD = toThreadId('thread-sim')
const WINDOW = 128_000
const SETTINGS = { autoRotateAtPercent: 0, summary: { enabled: true, atTokens: 400_000 } }
const OPERATOR = 'operator request: keep the plan word for word'
const ANSWER = 'the answer: the plan stays as written'

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
  infos(): string[] {
    return this.entries
      .filter((entry) => entry.severity === ELogSeverity.Info)
      .map((entry) => entry.message)
  }
}

const stamped = ({ body, seq }: { body: RecordEventBody; seq: number }): RecordEvent =>
  ({
    ...body,
    id: toEventId(`${THREAD}:${seq}`),
    seq,
    threadId: THREAD,
    runId: toRunId('run-sim'),
    depth: 0,
    at: new Date(seq * 1000).toISOString(),
    epoch: 1,
    prevHash: '',
  }) as RecordEvent

const cacheOf = (records: readonly RecordEvent[]) => ({
  visibleRecords: () => visibleEvents(records),
  visibleLoopEvents: () => visibleLoopEvents(records),
  windowEvents: () => records,
  hostState: () => ({ visibility: records.reduce(stepVisibility, EMPTY_VISIBILITY) }),
  ready: async () => undefined,
})

const pipeline = plainPipeline({ prompt: () => EMPTY_PROMPT, launchDirectory: '/w' })

type Sim = {
  records: RecordEvent[]
  append(body: RecordEventBody): void
  summary(): AutoSummary
  tokens(): number
  assembled(): string
  summaries(): number
  log: RecordingLog
}

const simOf = (model: ScriptedModel): Sim => {
  const records: RecordEvent[] = []
  const log = new RecordingLog()
  const append = (body: RecordEventBody): void => {
    records.push(stamped({ body, seq: records.length + 1 }))
  }
  const assembledOf = () =>
    assemble({
      rules: pipeline.rules,
      ctx: {
        events: visibleLoopEvents(records),
        threadId: THREAD,
        step: 0,
        provider: { id: 'scripted', modelId: 'scripted-1' },
      },
    }).assembled
  return {
    records,
    append,
    summary: () =>
      new AutoSummary({
        record: () => ({
          threadId: THREAD,
          eventCache: () => cacheOf(records),
          append: async ({ drafts, stillValid }) => {
            if (stillValid !== undefined && !(await stillValid())) return []
            const added = drafts.map((draft, index) =>
              stamped({
                body: draft as RecordEventBody,
                seq: records.length + index + 1,
              }),
            )
            records.push(...added)
            return added as never
          },
        }),
        runtime: () => ({ model, rotation: SETTINGS, trace: undefined }),
        ids: new SequentialIds(),
        threadKind: () => EContextThreadKind.TopLevel,
        log,
      }),
    tokens: () =>
      Math.ceil((requestSizeOf({ assembled: assembledOf(), tools: [] }).total ?? 0) / 3),
    assembled: () => JSON.stringify(assembledOf().messages),
    summaries: () => records.filter((event) => event.type === 'history-summarised').length,
    log,
  }
}

class LaggingModel extends ScriptedModel {
  private permits = 0
  private waiting: (() => void) | undefined
  constructor(script: ConstructorParameters<typeof ScriptedModel>[0]) {
    super(script)
    const answer = this.step
    this.step = async (args) => {
      await this.turn(args.signal)
      return answer(args)
    }
  }

  private async turn(signal: AbortSignal): Promise<void> {
    if (this.permits > 0) {
      this.permits -= 1
      return
    }
    if (signal.aborted) return
    await new Promise<void>((resolve) => {
      this.waiting = resolve
      signal.addEventListener('abort', () => resolve(), { once: true })
    })
  }

  finish(): void {
    if (this.waiting === undefined) this.permits += 1
    else this.waiting()
    this.waiting = undefined
  }
}

const NEARLY_FULL = WINDOW * 0.9

const runWhileSummarising = async (args: {
  steps: number
  resultChars: number
  lagSteps: number
}): Promise<{ highestSent: number; summaries: number; waits: number }> => {
  const model = new LaggingModel(
    Array.from({ length: 24 }, (_held, index) => ({ text: `summary ${index + 1}` })),
  )
  const sim = simOf(model)
  appendExchange(sim)
  const summary = sim.summary()
  let highestSent = 0
  let behind = 0
  let waits = 0
  for (let index = 0; index < args.steps; index += 1) {
    const used = sim.tokens()
    const opened = summary.beforeStep({ reading: { used, window: WINDOW } })
    if (used >= NEARLY_FULL) model.finish()
    if (await opened) {
      waits += 1
      behind = 0
    }
    const sent = sim.tokens()
    expect(sent).toBeLessThan(WINDOW)
    expectCarried(sim)
    highestSent = Math.max(highestSent, sent)
    appendStep({ sim, index, resultChars: args.resultChars, text: false })
    if (!summary.running()) continue
    behind += 1
    if (behind < args.lagSteps) continue
    model.finish()
    await summary.wait()
    behind = 0
  }
  await summary.abandon()
  return { highestSent, summaries: sim.summaries(), waits }
}

const modelOf = (): ScriptedModel =>
  new ScriptedModel(
    Array.from({ length: 24 }, (_held, index) => ({ text: `summary ${index + 1}` })),
    { id: 'scripted', modelId: 'scripted-1' },
  )

const appendExchange = (sim: Sim): void => {
  sim.append({ type: 'user-said', text: 'preamble: start the task' })
  sim.append({ type: 'assistant-said', parts: [{ type: 'text', text: ANSWER }] })
  sim.append({ type: 'user-said', text: OPERATOR })
  sim.append({ type: 'assistant-said', parts: [{ type: 'text', text: 'working on it' }] })
}

const appendStep = (args: {
  sim: Sim
  index: number
  resultChars: number
  text: boolean
}): void => {
  if (args.text)
    args.sim.append({
      type: 'assistant-said',
      parts: [{ type: 'text', text: `step ${args.index} finished` }],
    })
  args.sim.append({
    type: 'tool-called',
    name: 'bash',
    ordinal: 0,
    callId: toCallId(`call-${args.index}`),
    input: { command: `run ${args.index} ${'a'.repeat(1_600)}` },
  })
  args.sim.append({
    type: 'tool-result',
    name: 'bash',
    callId: toCallId(`call-${args.index}`),
    output: { text: 'b'.repeat(args.resultChars) },
  })
}

const expectCarried = (sim: Sim): void => {
  const assembled = sim.assembled()
  expect(assembled).toContain(OPERATOR)
  expect(assembled).toContain(ANSWER)
}

const run = async (args: {
  steps: number
  resultChars: number
  everyText?: number | undefined
  takeoverAt?: number | undefined
}): Promise<{ highest: number; summaries: number }> => {
  const sim = simOf(modelOf())
  appendExchange(sim)
  let summary = sim.summary()
  let highest = 0
  for (let index = 0; index < args.steps; index += 1) {
    appendStep({
      sim,
      index,
      resultChars: args.resultChars,
      text: args.everyText !== undefined && index % args.everyText === 0,
    })
    if (index === args.takeoverAt) {
      await summary.abandon()
      summary = sim.summary()
    }
    expect(sim.tokens()).toBeLessThan(WINDOW)
    expectCarried(sim)
    await summary.settle({ used: sim.tokens(), window: WINDOW })
    await summary.wait()
    expect(sim.tokens()).toBeLessThan(WINDOW)
    expectCarried(sim)
    highest = Math.max(highest, sim.tokens())
  }
  return { highest, summaries: sim.summaries() }
}

describe('automatic summaries across a tool-only run', () => {
  it('stays inside the window while the agent works on during each summary', async () => {
    const result = await runWhileSummarising({ steps: 60, resultChars: 25_000, lagSteps: 2 })

    expect(result.summaries).toBeGreaterThanOrEqual(3)
    expect(result.highestSent).toBeGreaterThan(89_600)
    expect(result.waits).toBe(0)
  }, 60_000)

  it('waits for a slow summary before the request would overflow', async () => {
    const result = await runWhileSummarising({ steps: 60, resultChars: 25_000, lagSteps: 50 })

    expect(result.summaries).toBeGreaterThanOrEqual(3)
    expect(result.highestSent).toBeGreaterThan(89_600)
    expect(result.highestSent).toBeLessThan(NEARLY_FULL)
    expect(result.waits).toBeGreaterThanOrEqual(3)
  }, 60_000)

  it('summarises several times and keeps the operator exchange word for word', async () => {
    const result = await run({ steps: 60, resultChars: 25_000 })

    expect(result.summaries).toBeGreaterThanOrEqual(3)
    expect(result.highest).toBeLessThan(WINDOW)
  }, 60_000)

  it('keeps up when the agent writes text between the tool steps', async () => {
    const result = await run({ steps: 60, resultChars: 25_000, everyText: 5 })

    expect(result.summaries).toBeGreaterThanOrEqual(2)
    expect(result.highest).toBeLessThan(WINDOW)
  }, 60_000)

  it('keeps up with small steps', async () => {
    const result = await run({ steps: 60, resultChars: 5_000 })

    expect(result.summaries).toBeGreaterThanOrEqual(1)
    expect(result.highest).toBeLessThan(WINDOW)
  }, 60_000)

  it('keeps up when a new host takes over in the middle', async () => {
    const result = await run({ steps: 60, resultChars: 25_000, takeoverAt: 25 })

    expect(result.summaries).toBeGreaterThanOrEqual(3)
    expect(result.highest).toBeLessThan(WINDOW)
  }, 60_000)

  it('does not repeat a summary on a stale reading after a takeover', async () => {
    const sim = simOf(modelOf())
    appendExchange(sim)
    const first = sim.summary()
    for (let index = 0; index < 12; index += 1)
      appendStep({ sim, index, resultChars: 25_000, text: false })
    const stale = { used: sim.tokens(), window: WINDOW }
    await first.settle(stale)
    await first.wait()
    expect(sim.summaries()).toBe(1)
    await first.settle(stale)
    await first.wait()
    expect(sim.summaries()).toBe(1)

    const second = sim.summary()
    await second.settle(stale)
    await second.wait()
    expect(sim.summaries()).toBe(1)

    for (let index = 12; index < 20; index += 1)
      appendStep({ sim, index, resultChars: 25_000, text: false })
    await second.settle(stale)
    await second.wait()
    expect(sim.summaries()).toBe(2)
  }, 60_000)

  it('summarises a window whose band holds only parallel tool calls', async () => {
    const sim = simOf(modelOf())
    appendExchange(sim)
    for (let index = 0; index < 100; index += 1)
      sim.append({
        type: 'tool-called',
        name: 'bash',
        ordinal: 0,
        callId: toCallId(`parallel-${index}`),
        input: { command: 'run' },
      })
    for (let index = 0; index < 100; index += 1)
      sim.append({
        type: 'tool-result',
        name: 'bash',
        callId: toCallId(`parallel-${index}`),
        output: { text: 'c'.repeat(4_000) },
      })
    sim.append({
      type: 'tool-called',
      name: 'bash',
      ordinal: 1,
      callId: toCallId('after-parallel'),
      input: { command: 'run' },
    })
    const summary = sim.summary()
    await summary.settle({ used: sim.tokens(), window: WINDOW })
    await summary.wait()

    expect(sim.summaries()).toBe(1)
    expect(sim.log.infos()).not.toContain(
      'the automatic summary stopped: it found no usable split, so it waits for the context to grow',
    )
  })
})
