import { describe, expect, it } from 'bun:test'

import { ScriptedModel, SequentialIds, type ModelRequest } from '@dltech/atlas-agent/testing'
import {
  EContextThreadKind,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  visibleEvents,
  visibleLoopEvents,
  type ModelPort,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { ELogSeverity, LogPort, type LogEntry } from '@dltech/atlas-observability'

import { AutoSummary } from '../auto-summary'

const THREAD = toThreadId('thread-sim')
const WINDOW = 128_000
const SETTINGS = { autoRotateAtPercent: 0, summary: { enabled: true, atTokens: 400_000 } }
const DENSE = 'x7f3 9a2e c4d1 '
const DENSE_CHARS_PER_TOKEN = 1.9

const overflowMessageOf = (got: number): string =>
  [
    'AI_APICallError: litellm.ContextWindowExceededError: litellm.BadRequestError: litellm._pre_call_checks: Context Window exceeded for given call. No models have context window large enough for this call.',
    `Model=azure/gpt-4o-mini, Max Input Tokens=${WINDOW}, Got=${got}`,
  ].join('\n')

const denseText = (chars: number): string =>
  DENSE.repeat(Math.ceil(chars / DENSE.length)).slice(0, chars)

const textCharsOf = (request: ModelRequest): number => {
  const system = request.assembled.system.map((block) => block.text)
  const messages = request.assembled.messages.flatMap(({ message }) =>
    message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
  )
  return [...system, ...messages].join('\n').length
}

class LimitedModel extends ScriptedModel {
  readonly refusedChars: number[] = []

  constructor(
    script: ConstructorParameters<typeof ScriptedModel>[0],
    private readonly limitTokens: number,
  ) {
    super(script)
    const answer = this.step
    this.step = async (args) => {
      const prompt = JSON.stringify(args.assembled)
      if (Math.ceil(prompt.length / DENSE_CHARS_PER_TOKEN) > this.limitTokens) {
        this.refusedChars.push(prompt.length)
        throw new Error(overflowMessageOf(Math.ceil(prompt.length / DENSE_CHARS_PER_TOKEN)))
      }
      return answer(args)
    }
  }
}

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
  messages(): string[] {
    return this.entries.map((entry) => entry.message)
  }
  warnings(): string[] {
    return this.entries
      .filter((entry) => entry.severity === ELogSeverity.Warn)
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
  hostState: () => ({ visibility: { spans: [] } }),
  ready: async () => undefined,
})

const summaryOf = (args: { model: ModelPort; records: RecordEvent[]; log: RecordingLog }) =>
  new AutoSummary({
    record: () => ({
      threadId: THREAD,
      eventCache: () => cacheOf(args.records),
      append: async ({ drafts }) => {
        const added = drafts.map((draft, index) =>
          stamped({ body: draft as RecordEventBody, seq: args.records.length + index + 1 }),
        )
        args.records.push(...added)
        return added as never
      },
    }),
    runtime: () => ({ model: args.model, rotation: SETTINGS, trace: undefined }),
    ids: new SequentialIds(),
    threadKind: () => EContextThreadKind.TopLevel,
    log: args.log,
  })

const appendRun = (args: { records: RecordEvent[]; count: number }): void => {
  const append = (body: RecordEventBody): void => {
    args.records.push(stamped({ body, seq: args.records.length + 1 }))
  }
  append({ type: 'user-said', text: 'the operator request' })
  for (let index = 0; index < args.count; index += 1) {
    append({
      type: 'tool-called',
      name: 'bash',
      ordinal: 0,
      callId: toCallId(`call-${index}`),
      input: { command: `run ${index}` },
    })
    append({
      type: 'tool-result',
      name: 'bash',
      callId: toCallId(`call-${index}`),
      output: { text: denseText(25_000) },
    })
  }
}

const summariesOf = (records: readonly RecordEvent[]): number =>
  records.filter((event) => event.type === 'history-summarised').length

const runSummary = async (model: ScriptedModel) => {
  const records: RecordEvent[] = []
  const log = new RecordingLog()
  appendRun({ records, count: 40 })
  const summary = summaryOf({ model, records, log })
  await summary.settle({ used: WINDOW * 0.9, window: WINDOW })
  await summary.wait()
  return { records, log }
}

describe('the automatic summary over a context that does not fit', () => {
  it('writes again with a smaller transcript and lands one summary', async () => {
    const model = new LimitedModel([{ text: 'the notes' }], WINDOW)
    const { records, log } = await runSummary(model)

    expect(model.refusedChars).toHaveLength(1)
    expect(model.requests).toHaveLength(1)
    expect(textCharsOf(model.requests[0] as ModelRequest)).toBeLessThan(
      model.refusedChars[0] as number,
    )
    expect(
      Math.ceil(textCharsOf(model.requests[0] as ModelRequest) / DENSE_CHARS_PER_TOKEN),
    ).toBeLessThan(WINDOW)
    expect(summariesOf(records)).toBe(1)
    expect(log.warnings()).toEqual([])
  })

  it('leaves the history alone when every attempt overflows', async () => {
    const records: RecordEvent[] = []
    const log = new RecordingLog()
    appendRun({ records, count: 40 })
    const model = new LimitedModel([{ text: 'the notes' }], 40_000)
    const summary = summaryOf({ model, records, log })
    await summary.settle({ used: WINDOW * 0.9, window: WINDOW })
    await summary.wait()

    expect(model.refusedChars).toHaveLength(3)
    expect(model.requests).toHaveLength(0)
    expect(summariesOf(records)).toBe(0)
    expect(log.warnings().length).toBeGreaterThan(0)
  })
})
