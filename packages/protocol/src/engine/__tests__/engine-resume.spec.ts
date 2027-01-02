import { describe, expect, it } from 'bun:test'

import { ECallFailure, ECallStatus, EExecOutcome, type CallOp, type CallResult } from '../../ops'
import { FrameQueue, sessionOverQueue, type DaemonSession } from '../../testing/client'
import { daemonToken } from '../auth'
import {
  CALL_JOURNAL_FORMAT,
  ECallJournalState,
  MemoryCallStore,
  type CallJournal,
} from '../call-store'
import { UNSUPPORTED_PROTECTION } from '../connection'
import { DaemonEngine } from '../daemon-engine'
import { defineOp, type CallContext } from '../group'

const SECRET = 'secret'
const SANDBOX = 'sandbox'
const OP: CallOp = { op: 'exec', argv: ['work'] }
const EXITED = { exitCode: 0, signal: null, outcome: EExecOutcome.Exited, outputBytes: 0 }

const runningJournal: CallJournal = {
  format: CALL_JOURNAL_FORMAT,
  state: ECallJournalState.Running,
  epoch: 1,
  op: OP,
  outputBytes: 0,
}

class HandedOverStore extends MemoryCallStore {
  constructor(private readonly handedOver: readonly string[]) {
    super()
  }

  async listRunning() {
    return this.handedOver.map((key) => ({ key, journal: runningJournal }))
  }
}

class SlowJournalStore extends MemoryCallStore {
  readonly writing: Promise<void>
  private readonly released: Promise<void>
  private entered: () => void = () => undefined
  release: () => void = () => undefined

  constructor() {
    super()
    this.writing = new Promise((resolve) => {
      this.entered = resolve
    })
    this.released = new Promise((resolve) => {
      this.release = resolve
    })
  }

  override async writeState(args: { key: string; journal: CallJournal }): Promise<void> {
    if (args.journal.state === ECallJournalState.Running) {
      this.entered()
      await this.released
    }
    await super.writeState(args)
  }
}

type Handlers = {
  run?: ((ctx: CallContext) => Promise<typeof EXITED>) | undefined
  resume?: ((ctx: CallContext) => Promise<typeof EXITED | null>) | undefined
}

const engineOn = (args: { store: MemoryCallStore; exec?: Handlers; stat?: Handlers['run'] }) => {
  const started: string[] = []
  const resumed: string[] = []
  const { resume } = args.exec ?? {}
  const exec = defineOp({
    op: 'exec',
    run: async ({ ctx }) => {
      started.push(ctx.key)
      return (await args.exec?.run?.(ctx)) ?? EXITED
    },
    ...(resume === undefined
      ? {}
      : {
          resume: async ({ ctx }) => {
            resumed.push(ctx.key)
            return await resume(ctx)
          },
        }),
  })
  const engine = new DaemonEngine({
    bootId: 'boot',
    version: 'test',
    token: daemonToken({ secret: SECRET, sandboxName: SANDBOX }),
    store: args.store,
    groups: [() => ({ name: 'exec', ops: [exec] })],
    health: () => ({ protection: UNSUPPORTED_PROTECTION }),
    onFault: () => {},
  })
  return { engine, started, resumed }
}

const connect = async (engine: DaemonEngine): Promise<DaemonSession> => {
  const queue = new FrameQueue()
  const link = engine.connect({ send: (text) => queue.pushText(text), close: () => {} })
  const session = sessionOverQueue({
    queue,
    sendText: (text) => link.receive(text),
    close: () => link.closed(),
    closed: new Promise(() => {}),
  })
  session.send({
    kind: 'hello',
    sessionId: 'session',
    epoch: 1,
    token: daemonToken({ secret: SECRET, sandboxName: SANDBOX }),
  })
  await session.until((frame) => frame.kind === 'hello-reply', { label: 'hello-reply' })
  return session
}

const resultOf = async (session: DaemonSession, key: string): Promise<CallResult> => {
  session.send({ kind: 'run', key, epoch: 1, op: OP })
  const frame = await session.until((next) => next.kind === 'result' && next.key === key, {
    label: `result ${key}`,
  })
  if (frame.kind !== 'result') throw new Error('unreachable')
  return frame.result
}

const codeOf = (result: CallResult | undefined): ECallFailure | undefined =>
  result?.status === ECallStatus.Failed ? result.error.code : undefined

const storedResultOf = (store: MemoryCallStore, key: string): CallResult | undefined => {
  const journal = store.journalOf(key)
  return journal?.state === ECallJournalState.Done ? journal.result : undefined
}

const handedOver = async (key: string): Promise<HandedOverStore> => {
  const store = new HandedOverStore([key])
  await store.writeState({ key, journal: runningJournal })
  return store
}

describe('opening the engine after a daemon replacement', () => {
  it('continues a journaled call instead of running it', async () => {
    const store = await handedOver('k')
    const { engine, started, resumed } = engineOn({
      store,
      exec: { resume: async () => EXITED },
    })
    await engine.open({ resumeCalls: true })

    const result = await resultOf(await connect(engine), 'k')

    expect(result.status).toBe(ECallStatus.Ok)
    expect(resumed).toEqual(['k'])
    expect(started).toEqual([])
    expect(engine.runCount()).toBe(1)
  })

  it('answers interrupted when there is nothing to continue', async () => {
    const store = await handedOver('k')
    const { engine, started } = engineOn({ store, exec: { resume: async () => null } })
    await engine.open({ resumeCalls: true })

    expect(codeOf(await resultOf(await connect(engine), 'k'))).toBe(ECallFailure.Interrupted)
    expect(started).toEqual([])
  })

  it('resumes nothing unless it is told that the processes were handed over', async () => {
    const store = await handedOver('k')
    const { engine, started, resumed } = engineOn({
      store,
      exec: { resume: async () => EXITED },
    })
    await engine.open()

    expect(store.journalOf('k')?.state).toBe(ECallJournalState.Running)
    expect(codeOf(await resultOf(await connect(engine), 'k'))).toBe(ECallFailure.Interrupted)
    expect(resumed).toEqual([])
    expect(started).toEqual([])
  })
})

describe('detaching the engine', () => {
  const startHeld = async (resumable: boolean) => {
    const store = new MemoryCallStore()
    const signals: AbortSignal[] = []
    const { engine } = engineOn({
      store,
      exec: {
        run: (ctx) => {
          signals.push(ctx.signal)
          return new Promise((resolve) => {
            ctx.signal.addEventListener('abort', () => resolve(EXITED))
          })
        },
        ...(resumable ? { resume: async () => EXITED } : {}),
      },
    })
    await engine.open()
    const session = await connect(engine)
    session.send({ kind: 'run', key: 'k', epoch: 1, op: OP })
    await session.until((frame) => frame.kind === 'run-reply', { label: 'run-reply' })
    return { engine, store, signals }
  }

  it('leaves a resumable call running and journaled', async () => {
    const { engine, store, signals } = await startHeld(true)

    await engine.detach({ graceMs: 20 })

    expect(signals[0]?.aborted).toBe(false)
    expect(store.journalOf('k')?.state).toBe(ECallJournalState.Running)
  })

  it('starts a call that is still being journaled before it lets go', async () => {
    const store = new SlowJournalStore()
    const { engine, started } = engineOn({ store, exec: { resume: async () => EXITED } })
    await engine.open()
    const session = await connect(engine)
    session.send({ kind: 'run', key: 'k', epoch: 1, op: OP })
    await store.writing

    let letGo = false
    const detached = engine.detach({ graceMs: 2_000 }).then(() => {
      letGo = true
    })
    await Bun.sleep(20)
    expect(letGo).toBe(false)
    store.release()
    await detached

    expect(started).toEqual(['k'])
  })

  it('ends a call whose journal outlasts the wait, and never starts it', async () => {
    const store = new SlowJournalStore()
    const { engine, started } = engineOn({ store, exec: { resume: async () => EXITED } })
    await engine.open()
    const session = await connect(engine)
    session.send({ kind: 'run', key: 'k', epoch: 1, op: OP })
    await store.writing

    await engine.detach({ graceMs: 20, dispatchMs: 20 })
    const handedOverResult = storedResultOf(store, 'k')
    store.release()
    await Bun.sleep(20)

    expect(codeOf(handedOverResult)).toBe(ECallFailure.Interrupted)
    expect(storedResultOf(store, 'k')).toEqual(handedOverResult)
    expect(started).toEqual([])
  })

  it('answers interrupted for a call that nothing can continue', async () => {
    const { engine, store, signals } = await startHeld(false)

    await engine.detach({ graceMs: 20 })

    expect(signals[0]?.aborted).toBe(true)
    expect(codeOf(storedResultOf(store, 'k'))).toBe(ECallFailure.Interrupted)
  })
})
