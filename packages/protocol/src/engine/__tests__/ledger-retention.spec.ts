import { describe, expect, it, setSystemTime } from 'bun:test'

import { EDaemonAnswer } from '@dltech/atlas-core'

import { ECallStatus } from '../../ops'
import { ECallJournalState, MemoryCallStore } from '../call-store'
import { OP, fresh, hold, ledgerOn, sleep, until } from './ledger-retention.fixture'

describe('a running daemon evicts records that age out', () => {
  it('drops a finished record past the age limit from memory and from disk', async () => {
    const clock = fresh()
    const store = new MemoryCallStore()
    const { ledger, run } = ledgerOn({
      store,
      now: clock.now,
      retention: { maxAgeMs: 1_000, maxBytes: 1 << 30 },
    })
    await run('old')
    expect(store.journalOf('old')?.state).toBe(ECallJournalState.Done)

    clock.advance(61_000)
    await run('fresh')
    await until(() => ledger.retained().finished === 1, 'the old record to go')

    expect(store.journalOf('old')).toBeUndefined()
    expect(store.journalOf('fresh')?.state).toBe(ECallJournalState.Done)
    expect(await ledger.answer({ key: 'old' })).toBe(EDaemonAnswer.NeverSeen)
    expect(await ledger.ack({ key: 'old', epoch: 0 })).toMatchObject({ ok: false })
  })

  it('drops the oldest records once the byte budget is exceeded', async () => {
    const clock = fresh()
    const store = new MemoryCallStore()
    const { ledger, run } = ledgerOn({
      store,
      now: clock.now,
      retention: { maxAgeMs: 60 * 60 * 1000, maxBytes: 250 },
      output: 100,
    })
    await run('first')
    clock.advance(61_000)
    await run('second')
    clock.advance(61_000)
    await run('third')
    await until(() => ledger.retained().finished === 2, 'the oldest record to go')

    expect(store.journalOf('first')).toBeUndefined()
    expect(store.journalOf('second')).toBeDefined()
    expect(store.journalOf('third')).toBeDefined()
  })

  it('keeps the newest record even when it alone exceeds the budget', async () => {
    const clock = fresh()
    const store = new MemoryCallStore()
    const { ledger, run } = ledgerOn({
      store,
      now: clock.now,
      retention: { maxAgeMs: 60 * 60 * 1000, maxBytes: 10 },
      output: 1_000,
    })

    await run('huge')

    await sleep(20)
    expect(store.journalOf('huge')).toBeDefined()
    expect(ledger.retained().finished).toBe(1)
  })

  it('never evicts a call that is still running', async () => {
    const clock = fresh()
    const store = new MemoryCallStore()
    const held = hold()
    const { ledger, run } = ledgerOn({
      store,
      now: clock.now,
      retention: { maxAgeMs: 1_000, maxBytes: 1 << 30 },
      hold: { key: 'slow', gate: held.opened },
    })
    const running = run('slow')
    await until(() => store.journalOf('slow') !== undefined, 'the slow journal')

    clock.advance(61_000)
    await run('quick')
    await sleep(20)

    expect(store.journalOf('slow')?.state).toBe(ECallJournalState.Running)
    expect(ledger.retained().finished).toBe(1)

    held.open()
    await running
  })

  it('keeps a finished record while the pod sleeps past the age limit', async () => {
    const store = new MemoryCallStore()
    const { ledger, run, started } = ledgerOn({
      store,
      retention: { maxAgeMs: 60 * 60 * 1000, maxBytes: 1 << 30 },
    })
    await run('uncollected')
    try {
      setSystemTime(new Date(Date.now() + 5 * 60 * 60 * 1000))
      await run('after-wake')
      await sleep(20)

      expect(ledger.retained().finished).toBe(2)
      expect((await run('uncollected')).status).toBe(ECallStatus.Ok)
      expect(started).toEqual(['uncollected', 'after-wake'])
    } finally {
      setSystemTime()
    }
  })

  it('refuses a stale holder that asks for an evicted key', async () => {
    const clock = fresh()
    const { ledger, run, results } = ledgerOn({
      store: new MemoryCallStore(),
      now: clock.now,
      retention: { maxAgeMs: 1_000, maxBytes: 1 << 30 },
    })
    await run('gone')
    clock.advance(61_000)
    await run('fresh')
    await until(() => ledger.retained().finished === 1, 'the old record to go')
    ledger.hello({ epoch: 2 })
    const answered = results.length

    const outcome = await ledger.run({
      key: 'gone',
      epoch: 1,
      op: OP,
      owner: {},
      fromOffset: 0,
      onReply: () => {},
      sink: { output: () => {}, result: (result) => results.push({ key: 'gone', ...result }) },
    })

    expect(outcome.ok).toBe(false)
    expect(results).toHaveLength(answered)
  })

  it('answers a re-run of an evicted key instead of running it again', async () => {
    const clock = fresh()
    const { ledger, run, started } = ledgerOn({
      store: new MemoryCallStore(),
      now: clock.now,
      retention: { maxAgeMs: 1_000, maxBytes: 1 << 30 },
    })
    await run('gone')
    clock.advance(61_000)
    await run('fresh')
    await until(() => ledger.retained().finished === 1, 'the old record to go')

    const again = await run('gone')

    expect(started).toEqual(['gone', 'fresh'])
    expect(again.status).toBe(ECallStatus.Failed)
    if (again.status === 'failed') expect(again.error.message).toContain('dropped the record')
  })
})
