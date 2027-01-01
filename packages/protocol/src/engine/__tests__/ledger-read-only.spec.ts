import { describe, expect, it } from 'bun:test'

import { EDaemonAnswer, EFileContent } from '@dltech/atlas-core'

import { ECallStatus, type CallOp, type CallResult, type OpName } from '../../ops'
import {
  CALL_JOURNAL_FORMAT,
  ECallJournalState,
  MemoryCallStore,
  type CallStore,
} from '../call-store'
import type { RegisteredOp } from '../group'
import { CallLedger } from '../ledger'
import { fresh, hold, until } from './ledger-retention.fixture'

const STAT_VALUE = { size: 1, mode: 0o644, mtimeMs: 1, isFile: true, isDirectory: false }

const READ_ONLY: readonly CallOp[] = [
  { op: 'stat', path: '/a' },
  { op: 'readLink', path: '/a' },
  { op: 'readFile', path: '/a' },
  { op: 'readBytes', path: '/a' },
  { op: 'readLines', path: '/a', firstLine: 1, limit: 1 },
  { op: 'readDirectory', path: '/' },
  { op: 'glob', pattern: '*', cwd: '/' },
  { op: 'grep', pattern: 'x', path: '/' },
  { op: 'digestFile', path: '/a' },
]

const STAT: CallOp = { op: 'stat', path: '/a' }
const MKDIR: CallOp = { op: 'mkdir', path: '/made' }

const ledgerOver = (args: {
  store: CallStore
  gate?: Promise<void> | undefined
  now?: (() => number) | undefined
}) => {
  const started: string[] = []
  const answering = (op: OpName, value: unknown): RegisteredOp => ({
    op,
    run: async ({ ctx }) => {
      started.push(ctx.key)
      await args.gate
      return value
    },
  })
  const ops = [
    answering('stat', STAT_VALUE),
    answering('readLink', null),
    answering('readFile', 'a'),
    answering('readBytes', 'YQ=='),
    answering('readLines', { stat: STAT_VALUE, content: { kind: EFileContent.NotAFile } }),
    answering('readDirectory', []),
    answering('glob', []),
    answering('grep', []),
    answering('digestFile', { sha256: 'a'.repeat(64), size: 1, head: 'YQ==' }),
    answering('mkdir', null),
  ]
  const ledger = new CallLedger({
    store: args.store,
    bootId: 'boot',
    ops: new Map<OpName, RegisteredOp>(ops.map((op) => [op.op, op])),
    publish: () => {},
    onFault: () => {},
    onRunning: () => {},
    now: args.now,
    retention: { maxAgeMs: 1_000, maxBytes: 1 << 30 },
  })
  const run = (params: { key: string; op: CallOp }): Promise<CallResult> =>
    new Promise((resolve, reject) => {
      ledger
        .run({
          ...params,
          epoch: 1,
          owner: {},
          fromOffset: 0,
          onReply: () => {},
          sink: { output: () => {}, result: ({ result }) => resolve(result) },
        })
        .catch(reject)
    })
  return { ledger, run, started }
}

const countedStore = (): { store: CallStore; writes: string[] } => {
  const inner = new MemoryCallStore()
  const writes: string[] = []
  return {
    writes,
    store: {
      prune: () => inner.prune(),
      readState: (args) => inner.readState(args),
      writeState: (args) => {
        writes.push(`${args.key}:${args.journal.state}`)
        return inner.writeState(args)
      },
      appendOutput: (args) => inner.appendOutput(args),
      readOutput: (args) => inner.readOutput(args),
      remove: (args) => inner.remove(args),
    },
  }
}

describe('a read-only op', () => {
  for (const op of READ_ONLY) {
    it(`${op.op} never writes the durable journal`, async () => {
      const { store, writes } = countedStore()
      const { run } = ledgerOver({ store })

      expect((await run({ key: 'k', op })).status).toBe(ECallStatus.Ok)

      expect(writes).toEqual([])
    })
  }

  it('leaves a changing op journaled before and after it runs', async () => {
    const { store, writes } = countedStore()
    const { run } = ledgerOver({ store })

    await run({ key: 'k', op: MKDIR })

    expect(writes).toEqual(['k:running', 'k:done'])
  })

  it('answers a repeat on the same boot from memory, without a second run', async () => {
    const { ledger, run, started } = ledgerOver({ store: new MemoryCallStore() })

    const first = await run({ key: 'k', op: STAT })

    expect(await ledger.answer({ key: 'k' })).toBe(EDaemonAnswer.Done)
    expect(await run({ key: 'k', op: STAT })).toEqual(first)
    expect(started).toEqual(['k'])
  })

  it('joins a second connection to the run that is still going', async () => {
    const gate = hold()
    const { ledger, run, started } = ledgerOver({
      store: new MemoryCallStore(),
      gate: gate.opened,
    })
    const first = run({ key: 'k', op: STAT })
    await until(() => started.length === 1, 'the stat to start')

    expect(await ledger.answer({ key: 'k' })).toBe(EDaemonAnswer.Running)
    const second = run({ key: 'k', op: STAT })
    gate.open()

    expect((await Promise.all([first, second])).map((result) => result.status)).toEqual([
      ECallStatus.Ok,
      ECallStatus.Ok,
    ])
    expect(started).toEqual(['k'])
  })

  it('runs again on the next boot, which never saw it', async () => {
    const store = new MemoryCallStore()
    await ledgerOver({ store }).run({ key: 'k', op: STAT })
    const next = ledgerOver({ store })

    expect(await next.ledger.answer({ key: 'k' })).toBe(EDaemonAnswer.NeverSeen)
    expect((await next.run({ key: 'k', op: STAT })).status).toBe(ECallStatus.Ok)
    expect(next.started).toEqual(['k'])
  })

  it('runs again over the running journal an older daemon left on disk', async () => {
    const store = new MemoryCallStore()
    await store.writeState({
      key: 'k',
      journal: {
        format: CALL_JOURNAL_FORMAT,
        state: ECallJournalState.Running,
        epoch: 1,
        op: STAT,
        outputBytes: 0,
      },
    })
    const { run, started } = ledgerOver({ store })

    expect((await run({ key: 'k', op: STAT })).status).toBe(ECallStatus.Ok)
    expect(started).toEqual(['k'])
  })

  it('runs again once its record was evicted, instead of reporting it dropped', async () => {
    const clock = fresh()
    const { ledger, run, started } = ledgerOver({ store: new MemoryCallStore(), now: clock.now })
    await run({ key: 'old', op: STAT })
    clock.advance(61_000)
    await run({ key: 'fresh', op: STAT })
    await until(() => ledger.retained().finished === 1, 'the old record to go')

    expect((await run({ key: 'old', op: STAT })).status).toBe(ECallStatus.Ok)
    expect(started).toEqual(['old', 'fresh', 'old'])
  })

  it('is acked like any other call', async () => {
    const { ledger, run } = ledgerOver({ store: new MemoryCallStore() })
    await run({ key: 'k', op: STAT })

    expect(await ledger.ack({ key: 'k', epoch: 1 })).toEqual({ ok: true })
    expect(await ledger.answer({ key: 'k' })).toBe(EDaemonAnswer.NeverSeen)
  })
})

describe('the reads a changing op builds on', () => {
  it('reach the disk before it starts, and no other call reads do', async () => {
    const { store, writes } = countedStore()
    const { run } = ledgerOver({ store })
    await run({ key: 'edit.0', op: STAT })
    await run({ key: 'other.0', op: STAT })
    await run({ key: 'loose', op: STAT })

    await run({ key: 'edit.1', op: MKDIR })
    await run({ key: 'edit.2', op: MKDIR })

    expect(writes).toEqual([
      'edit.0:done',
      'edit.1:running',
      'edit.1:done',
      'edit.2:running',
      'edit.2:done',
    ])
  })

  it('are written once, before either starts, when two changing ops start together', async () => {
    const { store, writes } = countedStore()
    const kept = hold()
    const slow: CallStore = {
      prune: () => store.prune(),
      readState: (args) => store.readState(args),
      writeState: async (args) => {
        await store.writeState(args)
        if (args.key === 'clone.0') await kept.opened
      },
      appendOutput: (args) => store.appendOutput(args),
      readOutput: (args) => store.readOutput(args),
      remove: (args) => store.remove(args),
    }
    const { run, started } = ledgerOver({ store: slow })
    await run({ key: 'clone.0', op: STAT })

    const changes = [run({ key: 'clone.1', op: MKDIR }), run({ key: 'clone.2', op: MKDIR })]
    await until(() => writes.length > 0, 'the read to be written')
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(writes).toEqual(['clone.0:done'])
    expect(started).toEqual(['clone.0'])
    kept.open()
    expect((await Promise.all(changes)).map((result) => result.status)).toEqual([
      ECallStatus.Ok,
      ECallStatus.Ok,
    ])
  })

  it('answer a replay on the next boot with what they saw before the change', async () => {
    const store = new MemoryCallStore()
    const { run } = ledgerOver({ store })
    await run({ key: 'edit.0', op: STAT })
    await run({ key: 'edit.1', op: MKDIR })
    const next = ledgerOver({ store })

    expect((await next.run({ key: 'edit.0', op: STAT })).status).toBe(ECallStatus.Ok)
    expect((await next.run({ key: 'edit.1', op: MKDIR })).status).toBe(ECallStatus.Ok)
    expect(next.started).toEqual([])
  })

  it('leave the disk when they are acked, before and after a restart', async () => {
    const store = new MemoryCallStore()
    const { ledger, run } = ledgerOver({ store })
    for (const scope of ['a', 'b']) {
      await run({ key: `${scope}.0`, op: STAT })
      await run({ key: `${scope}.1`, op: MKDIR })
    }
    expect(store.journalOf('a.0')).toBeDefined()

    expect(await ledger.ack({ key: 'a.0', epoch: 1 })).toEqual({ ok: true })
    expect(store.journalOf('a.0')).toBeUndefined()

    const next = ledgerOver({ store })
    next.ledger.hello({ epoch: 1 })
    expect(await next.ledger.ack({ key: 'b.0', epoch: 1 })).toEqual({ ok: true })
    expect(await next.ledger.ack({ key: 'b.1', epoch: 1 })).toEqual({ ok: true })
    expect(store.journalOf('b.1')).toBeUndefined()
  })
})
