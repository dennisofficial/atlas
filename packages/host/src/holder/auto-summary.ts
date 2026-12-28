import {
  bandPointsOf,
  currentRequestLines,
  ECompactionAnchor,
  EContextThreadKind,
  EModelPurpose,
  fallbackSplitOf,
  loopEventsOf,
  nearlyFullOf,
  scoredSplitOf,
  splitBatchesOf,
  splitFloorOf,
  splitQuestionsOf,
  splitRangeOf,
  splitStateOf,
  splitWindowOf,
  summaryDecisionOf,
  summaryThresholdOf,
  SPLIT_TIMEOUT_MS,
  transcriptForWindow,
  withoutEarlierSummaries,
  type ClassifierOutcome,
  type ClassifierPort,
  type ClassifierStatus,
  type Event,
  type IdPort,
  type ModelPort,
  type RecordEvent,
  type RotationSettings,
  type SplitChoice,
  type SplitPoint,
  type SplitWindow,
  type SummarySettings,
} from '@dltech/atlas-core'
import { withCarriedRequest, writeSummary } from '@dltech/atlas-native-commands'
import { logFieldsOf, type LogPort, type TracePort } from '@dltech/atlas-observability'

import type { SessionRecord } from './record/record-adapter'
import { summarySpan, ESummaryStatus } from './summary-telemetry'

export type AutoSummaryCache = {
  visibleRecords(): readonly RecordEvent[]
  visibleLoopEvents(): readonly Event[]
  windowEvents(): readonly RecordEvent[]
  ready(): Promise<void>
}

export type AutoSummaryRecord = {
  threadId: SessionRecord['threadId']
  eventCache(): AutoSummaryCache
  append: SessionRecord['append']
  appendChecked: SessionRecord['appendChecked']
}
export type AutoSummaryRuntime = {
  model: ModelPort
  rotation: RotationSettings
  trace?: TracePort | undefined
  classifier?: ClassifierPort | undefined
  classifierStatus?: ClassifierStatus | undefined
}

const EMPTY_SUMMARY = 'the model answered with an empty summary, so the history stays as it is'

class EmptySummaryError extends Error {
  constructor() {
    super(EMPTY_SUMMARY)
    this.name = 'EmptySummaryError'
  }
}

export type AutoSummaryArgs = {
  record(): AutoSummaryRecord | undefined
  runtime(): AutoSummaryRuntime | undefined
  ids: IdPort
  threadKind(): EContextThreadKind
  log?: LogPort | undefined
  signal?: AbortSignal | undefined
  settled?: (() => void) | undefined
}

export type Reading = { used: number | null; window: number | null }

export class AutoSummary {
  private flight: Promise<void> | undefined
  private failedAtTokens: number | undefined
  private doneAtUsed: number | undefined
  private doneAtSeq: number | undefined
  private landed = 0
  private readonly stop = new AbortController()
  private readonly stopSignal: AbortSignal

  constructor(private readonly args: AutoSummaryArgs) {
    this.stopSignal =
      args.signal === undefined
        ? this.stop.signal
        : AbortSignal.any([args.signal, this.stop.signal])
  }

  running(): boolean {
    return this.flight !== undefined
  }

  async abandon(): Promise<void> {
    this.stop.abort()
    await this.flight?.catch(() => undefined)
  }

  async beforeStep(args: {
    reading: Reading
    wait?: boolean | undefined
    signal?: AbortSignal | undefined
  }): Promise<boolean> {
    const landedBefore = this.landed
    this.start(args.reading)
    if (args.wait === false) return false
    if (!nearlyFullOf(args.reading)) return false
    await this.settledOrStopped(args.signal)
    return this.landed > landedBefore
  }

  start(reading: Reading): void {
    if (this.flight !== undefined) return
    if (this.stopSignal.aborted) return
    if (!this.due(reading)) return
    this.flight = this.run(reading)
      .catch((error: unknown) => this.fail(reading, error))
      .finally(() => {
        this.flight = undefined
        this.args.settled?.()
      })
  }

  async settle(reading: Reading): Promise<void> {
    if (!this.due(reading)) return
    this.start(reading)
  }

  async wait(): Promise<void> {
    await this.flight
  }

  private async settledOrStopped(signal: AbortSignal | undefined): Promise<void> {
    const flight = this.flight ?? Promise.resolve()
    if (signal === undefined) {
      await flight
      return
    }
    if (signal.aborted) return
    let handleStop: (() => void) | undefined
    const stopped = new Promise<void>((settle) => {
      handleStop = settle
      signal.addEventListener('abort', settle, { once: true })
    })
    try {
      await Promise.race([flight, stopped])
    } finally {
      if (handleStop !== undefined) signal.removeEventListener('abort', handleStop)
    }
  }

  private async ready(): Promise<boolean> {
    const cache = this.args.record()?.eventCache()
    if (cache === undefined) return false
    try {
      await cache.ready()
      return true
    } catch (error) {
      this.args.log?.info({
        source: 'holder.summary',
        message: 'the automatic summary was skipped because the record did not load',
        ...logFieldsOf({ error }),
      })
      return false
    }
  }

  private due(reading: Reading): boolean {
    const settings = this.settings()
    if (settings === undefined) return false
    if (this.args.threadKind() === EContextThreadKind.SubAgent) return false
    const decided = summaryDecisionOf({
      used: reading.used,
      window: reading.window,
      settings,
      failedAtTokens: this.failedAtTokens,
      doneAtTokens: this.doneAtUsed,
    })
    this.failedAtTokens = decided.gates.failedAtTokens
    this.doneAtUsed = decided.gates.doneAtTokens
    return decided.due
  }

  private settings(): SummarySettings | undefined {
    const runtime = this.args.runtime()
    return runtime?.rotation.summary
  }

  private fail(reading: Reading, error: unknown): void {
    if (this.stopSignal.aborted) {
      this.args.log?.info({
        source: 'holder.summary',
        message: 'the automatic summary stopped because the host is shutting down',
      })
      return
    }
    this.failedAtTokens = reading.used ?? undefined
    this.args.log?.warn({
      source: 'holder.summary',
      message:
        error instanceof EmptySummaryError
          ? EMPTY_SUMMARY
          : 'the automatic summary failed, so the history stays as it is',
      ...logFieldsOf({ error }),
    })
  }

  private async run(reading: Reading): Promise<void> {
    const record = this.args.record()
    const runtime = this.args.runtime()
    const settings = this.settings()
    if (record === undefined || runtime === undefined || settings === undefined) return
    if (!(await this.ready())) return
    const records = record.eventCache().visibleRecords()
    if (this.doneAtSeq !== undefined && records.at(-1)?.seq === this.doneAtSeq) return
    const window = splitWindowOf(records)
    if (this.summarisedNewerThanSpoke(records)) return
    if (window.points.length === 0) return
    const choice = await this.chooseSplit({ window, runtime })
    if (choice === undefined) return
    const loopEvents = record.eventCache().visibleLoopEvents()
    const range = splitRangeOf({ events: loopEvents, window, splitSeq: choice.seq })
    if (range === undefined) return
    const target = records.findLast((event) => event.seq <= range.throughSeq)
    if (target === undefined) return
    const threshold = summaryThresholdOf({ settings, window: reading.window }) ?? 0
    await summarySpan({
      trace: runtime.trace,
      threadId: record.threadId,
      model: runtime.model,
      threadKind: this.args.threadKind(),
      used: reading.used,
      window: reading.window,
      choice,
      thresholdTokens: threshold,
      run: async (report) => {
        const summary = await this.write({
          runtime,
          record,
          loopEvents,
          range,
          target,
          window: reading.window,
          signal: this.stopSignal,
        })
        if (this.stopSignal.aborted) return
        const appended = await record.appendChecked({
          threadId: record.threadId,
          runId: this.args.ids.nextRunId(),
          drafts: [
            {
              type: 'history-summarised',
              fromSeq: range.fromSeq,
              throughSeq: range.throughSeq,
              anchor: ECompactionAnchor.Prefix,
              summary,
              auto: true,
            },
          ],
          stillValid: async () =>
            (await this.ready()) && this.stillValid({ record, window, target }),
        })
        if (appended.length === 0) {
          this.args.log?.info({
            source: 'holder.summary',
            message: 'the summary was dropped: a rotation, a summary or a rewind touched the range',
          })
          return
        }
        report({ status: ESummaryStatus.Summarised })
        this.failedAtTokens = undefined
        this.doneAtUsed = reading.used ?? undefined
        this.doneAtSeq = record.eventCache().visibleRecords().at(-1)?.seq
        this.landed += 1
        this.args.log?.info({
          source: 'holder.summary',
          message: `summarised seq ${range.fromSeq} through ${range.throughSeq} automatically`,
        })
      },
    })
  }

  private async write(args: {
    runtime: AutoSummaryRuntime
    record: AutoSummaryRecord
    loopEvents: readonly Event[]
    range: { fromSeq: number; throughSeq: number }
    target: RecordEvent
    window: number | null
    signal: AbortSignal
  }): Promise<string> {
    const carried = currentRequestLines({
      events: loopEventsOf(args.record.eventCache().windowEvents()),
      throughSeq: args.range.throughSeq,
    })
    const transcript = transcriptForWindow({
      events: withoutEarlierSummaries(args.loopEvents),
      fromSeq: args.range.fromSeq,
      throughSeq: args.range.throughSeq,
      windowTokens: args.window,
      carriedChars: carried.join('\n').length,
    })
    const summary = await writeSummary({
      model: args.runtime.model,
      origin: { eventId: args.target.id, seq: args.target.seq },
      threadId: args.record.threadId,
      transcript,
      carried,
      signal: args.signal,
    })
    if (summary === '') throw new EmptySummaryError()
    return withCarriedRequest({ summary, carried })
  }

  private stillValid(args: {
    record: AutoSummaryRecord
    window: SplitWindow
    target: RecordEvent
  }): boolean {
    const fresh = args.record.eventCache().visibleRecords()
    const freshTarget = fresh.find((event) => event.seq === args.target.seq)
    return splitFloorOf(fresh) === args.window.floor && freshTarget?.id === args.target.id
  }

  private summarisedNewerThanSpoke(records: readonly RecordEvent[]): boolean {
    const summary = records.findLast((event) => event.type === 'history-summarised')?.seq ?? 0
    const reply = records.findLast((event) => event.type === 'assistant-said')?.seq ?? 0
    return summary > reply
  }

  private async chooseSplit(args: {
    window: SplitWindow
    runtime: AutoSummaryRuntime
  }): Promise<SplitChoice | undefined> {
    const classifier = args.runtime.classifier
    if (classifier === undefined || args.runtime.classifierStatus?.on !== true) {
      return fallbackSplitOf(args.window.points)
    }
    const state = splitStateOf(args.window.points)
    const scores: Record<string, number> = {}
    const batches = splitBatchesOf(
      bandPointsOf(args.window.points).filter((point) => point.toolOnly !== true),
    )
    let failures = 0
    for (const batch of batches) {
      const outcome = await this.classifyBatch({ classifier, state, batch })
      if (outcome === undefined || !outcome.ok) {
        failures += 1
        this.args.log?.warn({
          source: 'holder.summary',
          message: 'a split batch failed twice, so its points could not be scored',
          data: {
            fault: outcome?.fault ?? 'unavailable',
            detail: outcome?.detail ?? 'no answer',
          },
        })
        continue
      }
      for (const [name, answer] of Object.entries(outcome.answers)) {
        if (typeof answer.noul === 'number') scores[name] = answer.noul
      }
    }
    if (Object.keys(scores).length === 0) {
      this.args.log?.info({
        source: 'holder.summary',
        message:
          batches.length === 0
            ? 'the split fell back to the middle because the band had no point to ask about'
            : 'the split fell back to the middle because no point was scored',
        data: { batches: batches.length, failures },
      })
      return fallbackSplitOf(args.window.points)
    }
    return scoredSplitOf({ points: args.window.points, scores })
  }

  private async classifyBatch(args: {
    classifier: ClassifierPort
    state: string
    batch: readonly SplitPoint[]
  }): Promise<ClassifierOutcome | undefined> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const outcome = await args.classifier
        .classify({
          state: args.state,
          questions: splitQuestionsOf({ points: args.batch, state: args.state }),
          signal: AbortSignal.timeout(SPLIT_TIMEOUT_MS),
          purpose: EModelPurpose.SummarySplit,
        })
        .catch(() => undefined)
      if (outcome?.ok === true) return outcome
      if (attempt === 1) return outcome
    }
    return undefined
  }
}
