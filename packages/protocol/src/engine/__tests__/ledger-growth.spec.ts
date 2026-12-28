import { describe, expect, it } from 'bun:test'

import { ECallState } from '@dltech/atlas-core'

import { ECallStatus } from '../../ops'
import { MemoryCallStore, type CallJournal, type CallStore } from '../call-store'
import { windowOf } from '../window'
import { fresh, ledgerOn, until } from './ledger-retention.fixture'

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
