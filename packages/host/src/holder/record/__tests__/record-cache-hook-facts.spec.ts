import { describe, expect, it } from 'bun:test'
import { HOOK_FACT_KIND } from '@dltech/atlas-agent'
import type { ControlPlane } from '@dltech/atlas-control'
import { encodeHostState, toRunId } from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { RecordOnceLedger } from '../record-once-ledger'
import { THREAD, openThread, type ReadParams } from './resume-fixtures'
import { BIG_VALUE, checkpointRowOf, seedWithBigFact } from './spilled-fact-fixtures'

const HOOK_KEY = `${HOOK_FACT_KIND}:github-block-ci-watch:run_1:toolu_1`
const HOOK_DECISION = { decision: 'allow', input: { command: 'x'.repeat(2000) } }
const HOOK_FACT = { key: HOOK_KEY, kind: HOOK_FACT_KIND, value: HOOK_DECISION }
const CLOUD_FACT = { key: 'cloud-sync:files', kind: 'cloud-sync', value: BIG_VALUE }

const seededWith = async (facts: readonly { key: string; kind: string; value: unknown }[]) => {
  const { plane, epoch } = await openThread()
  const { events } = await seedWithBigFact({ plane, epoch, facts })
  return { plane, events }
}

const factReadsOf = (plane: ControlPlane): ReadParams[] => {
  const reads: ReadParams[] = []
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    if (params.onlyTypes !== undefined) reads.push(params)
    return readEvents(params)
  }
  return reads
}

const ledgerOver = (cache: RecordCache): RecordOnceLedger =>
  new RecordOnceLedger({
    cache,
    record: { append: () => Promise.reject(new Error('the ledger recorded a second decision')) },
    threadId: THREAD,
    runId: () => toRunId('run_2'),
  })

describe('RecordCache claimed from a checkpoint with spilled hook decisions', () => {
  it('reads the facts a holder looks up at once and leaves the hook decisions', async () => {
    const { plane, events } = await seededWith([HOOK_FACT, CLOUD_FACT])
    const cloudSeq = events.find(
      (event) => event.type === 'fact-recorded' && event.key === CLOUD_FACT.key,
    )?.seq as number
    const reads = factReadsOf(plane)

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(false)
    expect(reads.map((read) => read.onlySeqs)).toEqual([[cloudSeq]])
    expect(report.events).toBe(1)
    expect(cache.bookkeeping().fact(CLOUD_FACT.key)).toEqual({ found: true, value: BIG_VALUE })
    expect(cache.bookkeeping().fact(HOOK_KEY).found).toBe(true)
  })

  it('reads no event when only hook decisions are spilled', async () => {
    const { plane } = await seededWith([HOOK_FACT])
    const reads = factReadsOf(plane)

    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(cache.loadedFromFold()).toBe(false)
    expect(reads).toHaveLength(0)
    expect(report.pages).toBe(0)
  })

  it('answers a hook consulted before the claim from the record, without asking it again', async () => {
    const { plane } = await seededWith([HOOK_FACT, CLOUD_FACT])
    const ledger = ledgerOver(await RecordCache.load({ plane, threadId: THREAD }))

    const outcome = await ledger.once<unknown>({
      key: HOOK_KEY,
      decide: () => Promise.reject(new Error('the hook was consulted again')),
    })

    expect(outcome).toEqual(HOOK_DECISION)
    expect(await ledger.recall({ prefix: HOOK_FACT_KIND })).toEqual([
      { key: HOOK_KEY, value: HOOK_DECISION },
    ])
  })

  it('keeps a hook decision readable through a checkpoint written by the claiming host', async () => {
    const { plane, events } = await seededWith([HOOK_FACT])
    const first = await RecordCache.load({ plane, threadId: THREAD })
    const encoded = encodeHostState(first.hostState())
    await plane.writeCheckpoint({
      ...checkpointRowOf({ events, atSeq: events.length }),
      digest: encoded.digest,
      state: encoded.json,
      stateBytes: encoded.bytes,
    })

    const second = await RecordCache.load({ plane, threadId: THREAD })

    expect(second.loadedFromFold()).toBe(false)
    expect(await ledgerOver(second).recall({ prefix: HOOK_FACT_KIND })).toEqual([
      { key: HOOK_KEY, value: HOOK_DECISION },
    ])
  })
})
