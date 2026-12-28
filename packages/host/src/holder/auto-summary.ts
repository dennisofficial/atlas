import {
  bandPointsOf,
  currentRequestLines,
  ECompactionAnchor,
  EContextThreadKind,
  EModelPurpose,
  fallbackSplitOf,
  nearlyFullOf,
  scoredSplitOf,
  splitBatchesOf,
  splitQuestionsOf,
  splitRangeOf,
  splitStateOf,
  splitWindowOf,
  summaryDueOf,
  summaryThresholdOf,
  projectedRequestTokens,
  SPLIT_TIMEOUT_MS,
  type ClassifierPort,
  type ClassifierStatus,
  type Event,
  type IdPort,
  type ModelPort,
  type RecordEvent,
  type RotationSettings,
  type SplitChoice,
  type SplitWindow,
  type SummarySettings,
  transcriptOfRange,
} from '@dltech/atlas-core'
import { writeSummary } from '@dltech/atlas-native-commands'
import { logFieldsOf, type LogPort, type TracePort } from '@dltech/atlas-observability'

import type { SessionRecord } from './record/record-adapter'
import { summarySpan, ESummaryStatus } from './summary-telemetry'

export type AutoSummaryCache = {
  visibleRecords(): readonly RecordEvent[]
  visibleLoopEvents(): readonly Event[]
  loopsReady?(): Promise<void>
}

export type AutoSummaryRecord = {
  threadId: SessionRecord['threadId']
  eventCache(): AutoSummaryCache
  append: SessionRecord['append']
}
export type AutoSummaryRuntime = {
  model: ModelPort
  rotation: RotationSettings
  trace?: TracePort | undefined
  classifier?: ClassifierPort | undefined
  classifierStatus?: ClassifierStatus | undefined
}

const contextTokensAfterOf = (record: AutoSummaryRecord): { contextTokensAfter?: number } => {
  const after = projectedRequestTokens({
    events: record.eventCache().visibleLoopEvents(),
    nextRequestChars: 0,
  })
  return after === null ? {} : { contextTokensAfter: after }
}

export type AutoSummaryArgs = {
  record(): AutoSummaryRecord | undefined
  runtime(): AutoSummaryRuntime | undefined
  ids: IdPort
  threadKind(): EContextThreadKind
  log?: LogPort | undefined
}

export type Reading = { used: number | null; window: number | null }

export class AutoSummary {
  private flight: Promise<void> | undefined
  private failedAtTokens: number | undefined
  private doneAtUsed: number | undefined

  constructor(private readonly args: AutoSummaryArgs) {}

  async beforeStep(args: { reading: Reading; signal?: AbortSignal | undefined }): Promise<void> {
    this.start(args.reading, args.signal)
    if (nearlyFullOf(args.reading)) await this.flight
  }

  start(reading: Reading, signal?: AbortSignal | undefined): void {
    if (this.flight !== undefined) return
    if (!this.due(reading)) return
    this.flight = this.run(reading, signal)
      .catch((error: unknown) => this.fail(reading, error))
      .finally(() => {
        this.flight = undefined
      })
  }

  async settle(reading: Reading): Promise<void> {
    await this.ready()
    this.start(reading)
  }

  async wait(): Promise<void> {
    await this.flight
  }

  private async ready(): Promise<void> {
    const cache = this.args.record()?.eventCache()
    try {
      await cache?.loopsReady?.()
    } catch {
      return
    }
  }

  private due(reading: Reading): boolean {
    const settings = this.settings()
    if (settings === undefined) return false
    if (this.args.threadKind() === EContextThreadKind.SubAgent) return false
    if (this.doneAtUsed !== undefined && reading.used === this.doneAtUsed) return false
    return summaryDueOf({
      used: reading.used,
      window: reading.window,
      settings,
      failedAtTokens: this.failedAtTokens,
    })
  }

  private settings(): SummarySettings | undefined {
    const runtime = this.args.runtime()
    return runtime?.rotation.summary
  }

  private fail(reading: Reading, error: unknown): void {
    this.failedAtTokens = reading.used ?? undefined
    this.args.log?.warn({
      source: 'holder.summary',
      message: 'the automatic summary failed, so the history stays as it is',
      ...logFieldsOf({ error }),
    })
  }

  private async run(reading: Reading, signal: AbortSignal | undefined): Promise<void> {
    const record = this.args.record()
    const runtime = this.args.runtime()
    const settings = this.settings()
    if (record === undefined || runtime === undefined || settings === undefined) return
    const records = record.eventCache().visibleRecords()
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
        const summary = await this.write({ runtime, record, loopEvents, range, target, signal })
        if (summary === undefined) return
        if (!this.stillValid({ record, window, target })) {
          this.args.log?.info({
            source: 'holder.summary',
            message: 'the summary was dropped: a rotation, a summary or a rewind touched the range',
          })
          return
        }
        await record.append({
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
        })
        report({
          status: ESummaryStatus.Summarised,
          ...contextTokensAfterOf(record),
        })
        this.doneAtUsed = reading.used ?? undefined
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
    signal: AbortSignal | undefined
  }): Promise<string | undefined> {
    const transcript = transcriptOfRange({
      events: args.loopEvents,
      fromSeq: args.range.fromSeq,
      throughSeq: args.range.throughSeq,
    })
    const carried = currentRequestLines({
      events: args.loopEvents,
      throughSeq: args.range.throughSeq,
    })
    const summary = await writeSummary({
      model: args.runtime.model,
      origin: { eventId: args.target.id, seq: args.target.seq },
      threadId: args.record.threadId,
      transcript,
      carried,
      ...(args.signal === undefined ? {} : { signal: args.signal }),
    })
    return summary === '' ? undefined : summary
  }

  private stillValid(args: {
    record: AutoSummaryRecord
    window: SplitWindow
    target: RecordEvent
  }): boolean {
    const fresh = args.record.eventCache().visibleRecords()
    const floor = fresh.findLast(
      (event) => event.type === 'rotated' || event.type === 'history-summarised',
    )?.seq
    const freshTarget = fresh.find((event) => event.seq === args.target.seq)
    return (floor ?? 0) === args.window.floor && freshTarget?.id === args.target.id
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
    const batches = splitBatchesOf(bandPointsOf(args.window.points))
    for (const batch of batches) {
      const outcome = await classifier
        .classify({
          state,
          questions: splitQuestionsOf({ points: batch, state }),
          signal: AbortSignal.timeout(SPLIT_TIMEOUT_MS),
          purpose: EModelPurpose.SummarySplit,
        })
        .catch(() => undefined)
      if (outcome === undefined || !outcome.ok) return fallbackSplitOf(args.window.points)
      for (const [name, answer] of Object.entries(outcome.answers)) {
        if (typeof answer.noul === 'number') scores[name] = answer.noul
      }
    }
    return scoredSplitOf({ points: args.window.points, scores })
  }
}
