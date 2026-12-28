import { describe, expect, it } from 'bun:test'

import { ScriptedModel, SequentialIds } from '@dltech/atlas-agent/testing'
import {
  EContextThreadKind,
  stepVisibility,
  type Event,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { AutoSummary, type AutoSummaryCache, type AutoSummaryRecord } from '../auto-summary'
import { RecordCache } from '../record/record-cache'
import { WindowNotLoadedError } from '../record/record-window'
import { seeded } from '../record/__tests__/checkpoint-fixtures'
import { THREAD } from '../record/__tests__/resume-fixtures'

const SETTINGS = { autoRotateAtPercent: 0, summary: { enabled: true, atTokens: 400_000 } }

const reading = { used: 500_000, window: 1_000_000 }

const summaryOf = (args: {
  cache: AutoSummaryCache
  model: ScriptedModel
  appended: RecordEventBody[]
}): AutoSummary =>
  new AutoSummary({
    record: (): AutoSummaryRecord => ({
      threadId: THREAD,
      eventCache: () => args.cache,
      append: async ({ drafts, stillValid }) => {
        if (stillValid !== undefined && !(await stillValid())) return []
        for (const draft of drafts) args.appended.push(draft as RecordEventBody)
        return []
      },
    }),
    runtime: () => ({ model: args.model, rotation: SETTINGS, trace: undefined }),
    ids: new SequentialIds(),
    threadKind: () => EContextThreadKind.TopLevel,
  })

const fakeCacheOf = (args: {
  events: readonly RecordEvent[]
  ready: () => Promise<void>
}): AutoSummaryCache => ({
  visibleRecords: () => args.events,
  visibleLoopEvents: () => args.events as readonly Event[],
  windowEvents: () => args.events,
  hostState: () => ({ visibility: args.events.reduce(stepVisibility, { spans: [] }) }),
  ready: args.ready,
})

describe('AutoSummary on a record claimed from a checkpoint', () => {
  it('does not load the record at a turn end when no summary is due', async () => {
    const { plane } = await seeded(700, [100])
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    let loads = 0
    const summary = summaryOf({
      cache: fakeCacheOf({
        events: [],
        ready: async () => {
          loads += 1
        },
      }),
      model: new ScriptedModel([{ text: 'the summary' }]),
      appended: [],
    })

    await summary.settle({ used: 100_000, window: 1_000_000 })

    expect(loads).toBe(0)
    expect(summary.running()).toBe(false)
    expect(() => cache.visibleRecords()).toThrow(WindowNotLoadedError)
  }, 20_000)

  it('loads the lazy base before it reads the record', async () => {
    const { plane } = await seeded(700, [100])
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    expect(() => cache.visibleRecords()).toThrow(WindowNotLoadedError)
    const appended: RecordEventBody[] = []
    const summary = summaryOf({
      cache,
      model: new ScriptedModel([{ text: 'the summary' }]),
      appended,
    })

    await summary.beforeStep({ reading })
    await summary.wait()

    expect(appended).toHaveLength(1)
    expect(cache.visibleRecords().length).toBeGreaterThan(0)
  }, 20_000)

  it('does not hold off when the record fails to load', async () => {
    const { plane } = await seeded(40, [40])
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    await cache.ready()
    const events = cache.visibleRecords()
    let failing = true
    const appended: RecordEventBody[] = []
    const model = new ScriptedModel([{ text: 'the summary' }])
    const summary = summaryOf({
      cache: fakeCacheOf({
        events,
        ready: async () => {
          if (failing) throw new Error('the base did not load')
        },
      }),
      model,
      appended,
    })

    await summary.beforeStep({ reading })
    await summary.wait()
    expect(model.requests).toHaveLength(0)

    failing = false
    await summary.settle(reading)
    await summary.wait()
    expect(appended).toHaveLength(1)
  }, 20_000)
})
