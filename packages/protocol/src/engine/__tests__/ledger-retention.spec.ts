import { describe, expect, it } from 'bun:test'

import { EDaemonAnswer, ECallState } from '@dltech/atlas-core'

import { ECallStatus, EExecOutcome, type CallOp, type CallResult, type OpName } from '../../ops'
import { ECallJournalState, MemoryCallStore, type CallJournal, type CallStore } from '../call-store'
import { defineOp, type RegisteredOp } from '../group'
import { CallLedger } from '../ledger'
import { windowOf } from '../window'

const OP: CallOp = { op: 'exec', argv: ['work'] }

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const until = async (ready: () => boolean, what: string): Promise<void> => {
  for (let waited = 0; waited < 2_000; waited += 5) {
    if (ready()) return
    await sleep(5)
  }
  throw new Error(`timed out waiting for ${what}`)
}

const hold = (): { opened: Promise<void>; open(): void } => {
  let release = (): void => {}
  const opened = new Promise<void>((resolve) => {
    release = resolve
  })
  return { opened, open: () => release() }
}

type RunRecord = { key: string; result: CallResult }

const ledgerOn = (args: {
  store: CallStore
  now: () => number
  retention: { maxAgeMs: number; maxBytes: number }
  hold?: { key: string; gate: Promise<void> } | undefined
  output?: number | undefined
}) => {
  const started: string[] = []
  const results: RunRecord[] = []
  const exec = defineOp({
    op: 'exec',
    run: async ({ ctx }) => {
      started.push(ctx.key)
      if (args.output !== undefined) ctx.output(new Uint8Array(args.output))
      if (args.hold?.key === ctx.key) await args.hold.gate
      return { exitCode: 0, signal: null, outcome: EExecOutcome.Exited, outputBytes: 0 }
    },
  })
  const ledger = new CallLedger({
    store: args.store,
    bootId: 'boot',
    ops: new Map<OpName, RegisteredOp>([['exec', exec]]),
    publish: () => {},
    onFault: () => {},
    onRunning: () => {},
    now: args.now,
    retention: args.retention,
  })
  const run = (key: string): Promise<CallResult> =>
    new Promise<CallResult>((resolve, reject) => {
      ledger
        .run({
          key,
          epoch: 0,
          op: OP,
          owner: {},
          fromOffset: 0,
          onReply: () => {},
          sink: {
            output: () => {},
            result: ({ result }) => {
              results.push({ key, result })
              resolve(result)
            },
          },
        })
        .catch(reject)
    })
  return { ledger, run, started, results }
}

const fresh = (): { now: () => number; advance(ms: number): void } => {
  let clock = 1_000_000
  return {
    now: () => clock,
    advance: (ms) => {
      clock += ms
    },
  }
}

describe('a call steps a state that holds only its own key', () => {
  it('builds a one-key window without walking the states', () => {
    const states = new Map<string, ECallState>()
    for (let index = 0; index < 50_000; index += 1) states.set(`k${index}`, ECallState.Done)
    states.set('mine', ECallState.Running)
    const walked: string[] = []
    const watched: ReadonlyMap<string, ECallState> = {
      get: (key) => states.get(key),
      has: (key) => states.has(key),
      get size() {
        walked.push('size')
        return states.size
      },
      entries: () => {
        walked.push('entries')
        return states.entries()
      },
      keys: () => {
        walked.push('keys')
        return states.keys()
      },
      values: () => {
        walked.push('values')
        return states.values()
      },
      forEach: (callback) => {
        walked.push('forEach')
        states.forEach(callback)
      },
      [Symbol.iterator]: () => {
        walked.push('iterator')
        return states[Symbol.iterator]()
      },
    }

    const window = windowOf({ bootId: 'boot', epoch: 0, states: watched, key: 'mine' })

    expect(Object.keys(window.calls)).toEqual(['mine'])
    expect(window.calls.mine).toBe(ECallState.Running)
    expect(walked).toEqual([])
  })

  it('keeps one entry per call whatever the ledger already finished', async () => {
    const clock = fresh()
    const { ledger, run } = ledgerOn({
      store: new MemoryCallStore(),
      now: clock.now,
      retention: { maxAgeMs: 60 * 60 * 1000, maxBytes: 1 << 30 },
    })
    for (let index = 0; index < 1_000; index += 1) await run(`done-${index}`)
    const before = ledger.retained()
    expect(before.finished).toBe(1_000)

    await run('later')

    expect(ledger.retained()).toEqual({
      calls: before.calls + 1,
      finished: before.finished + 1,
      bytes: before.bytes,
    })
  })
})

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

class SlowPruneStore implements CallStore {
  private readonly memory = new MemoryCallStore()
  private release = (): void => {}
  readonly pruned: Promise<void> = new Promise<void>((resolve) => {
    this.release = resolve
  })
  began = false
  ended = false

  async prune(): Promise<void> {
    this.began = true
    await this.pruned
    this.ended = true
  }

  finish(): void {
    this.release()
  }

  readState(args: { key: string }): Promise<CallJournal | undefined> {
    return this.memory.readState(args)
  }

  writeState(args: { key: string; journal: CallJournal }): Promise<void> {
    return this.memory.writeState(args)
  }

  appendOutput(args: { key: string; bytes: Uint8Array }): Promise<void> {
    return this.memory.appendOutput(args)
  }

  readOutput(args: { key: string; offset: number }): Promise<Uint8Array> {
    return this.memory.readOutput(args)
  }

  remove(args: { key: string }): Promise<void> {
    return this.memory.remove(args)
  }
}

describe('startup pruning', () => {
  it('answers a call while a large calls directory is still being pruned', async () => {
    const clock = fresh()
    const store = new SlowPruneStore()
    const { ledger, run } = ledgerOn({
      store,
      now: clock.now,
      retention: { maxAgeMs: 1_000, maxBytes: 1 << 30 },
    })

    await ledger.open()
    expect(store.began).toBe(true)
    expect(store.ended).toBe(false)

    const result = await run('during-prune')
    expect(result.status).toBe(ECallStatus.Ok)
    expect(store.ended).toBe(false)

    store.finish()
    await until(() => store.ended, 'the prune to end')
  })
})
