import { describe, expect, it } from 'bun:test'

import { FrameQueue, sessionOverQueue, type DaemonSession } from '../../testing/client'
import { daemonToken } from '../auth'
import type { DaemonFrame } from '../../frames'
import { MemoryCallStore } from '../call-store'
import { ECloseCode, UNSUPPORTED_PROTECTION, type EpochKeep } from '../connection'
import { DaemonEngine } from '../daemon-engine'

const SECRET = 'secret'
const SANDBOX = 'sandbox'

const keptEpochs = () => {
  let kept: number | undefined
  return {
    held: () => kept,
    keep: (epoch: number) => {
      kept = epoch
    },
  }
}

const engineKeeping = async (epochs: EpochKeep): Promise<DaemonEngine> => {
  const engine = new DaemonEngine({
    bootId: 'boot',
    version: 'test',
    token: daemonToken({ secret: SECRET, sandboxName: SANDBOX }),
    store: new MemoryCallStore(),
    groups: [],
    epochs,
    health: () => ({ protection: UNSUPPORTED_PROTECTION }),
    onFault: () => {},
  })
  await engine.open({ resumeCalls: true })
  return engine
}

const hello = async (engine: DaemonEngine, epoch: number): Promise<string> => {
  const queue = new FrameQueue()
  const link = engine.connect({ send: (text) => queue.pushText(text), close: () => {} })
  const session: DaemonSession = sessionOverQueue({
    queue,
    sendText: (text) => link.receive(text),
    close: () => link.closed(),
    closed: new Promise(() => {}),
  })
  session.send({
    kind: 'hello',
    sessionId: 'session',
    epoch,
    token: daemonToken({ secret: SECRET, sandboxName: SANDBOX }),
  })
  const answer = await session.until(
    (frame) => frame.kind === 'hello-reply' || frame.kind === 'error',
    { label: 'the answer to hello' },
  )
  return answer.kind === 'error' ? answer.errorKind : answer.kind
}

describe('the accepted epoch over a daemon replacement', () => {
  it('still refuses an older host, though no call ran at the newer epoch', async () => {
    const epochs = keptEpochs()
    expect(await hello(await engineKeeping(epochs), 5)).toBe('hello-reply')

    const replaced = await engineKeeping(epochs)

    expect(await hello(replaced, 4)).toBe('stale-epoch')
    expect(await hello(replaced, 5)).toBe('hello-reply')
    expect(await hello(replaced, 6)).toBe('hello-reply')
    expect(epochs.held()).toBe(6)
  })
})

const confirmedLater = () => {
  let held: number | undefined
  const asks: { confirm(): void; fail(): void }[] = []
  return {
    asks,
    held: () => held,
    keep: (epoch: number) =>
      new Promise<void>((resolve, reject) => {
        asks.push({
          confirm: () => {
            held = epoch
            resolve()
          },
          fail: () => reject(new Error('no answer')),
        })
      }),
  }
}

const dial = (engine: DaemonEngine) => {
  const frames: DaemonFrame[] = []
  const closes: ECloseCode[] = []
  const link = engine.connect({
    send: (text) => void frames.push(JSON.parse(text) as DaemonFrame),
    close: ({ code }) => void closes.push(code),
  })
  return {
    link,
    closes,
    hello: (epoch: number) =>
      link.receive(
        JSON.stringify({
          kind: 'hello',
          sessionId: 'session',
          epoch,
          token: daemonToken({ secret: SECRET, sandboxName: SANDBOX }),
        }),
      ),
    answers: () =>
      frames.flatMap((frame): string[] => {
        if (frame.kind === 'error') return [frame.errorKind]
        return frame.kind === 'hello-reply' ? [frame.kind] : []
      }),
  }
}

const settled = (): Promise<void> => Bun.sleep(0)

const waiting = async () => {
  const epochs = confirmedLater()
  return { epochs, engine: await engineKeeping(epochs) }
}

describe('a higher epoch that is not kept yet', () => {
  it('is not answered until it is', async () => {
    const { epochs, engine } = await waiting()
    const host = dial(engine)

    host.hello(5)
    await settled()
    expect(host.answers()).toEqual([])

    epochs.asks[0]?.confirm()
    await settled()
    expect(host.answers()).toEqual(['hello-reply'])

    const again = dial(engine)
    again.hello(5)
    expect(again.answers()).toEqual(['hello-reply'])
    expect(epochs.asks).toHaveLength(1)
  })

  it('lets no lower epoch pass it, and yields to a higher one', async () => {
    const { epochs, engine } = await waiting()
    const first = dial(engine)
    const older = dial(engine)
    const newer = dial(engine)

    first.hello(5)
    older.hello(4)
    expect(older.answers()).toEqual(['stale-epoch'])
    newer.hello(6)

    epochs.asks[0]?.confirm()
    await settled()
    expect(first.answers()).toEqual(['stale-epoch'])
    expect(first.closes).toEqual([ECloseCode.Superseded])
    expect(newer.answers()).toEqual([])

    epochs.asks[1]?.confirm()
    await settled()
    expect(newer.answers()).toEqual(['hello-reply'])
  })

  it('makes a second hello of the same epoch wait too', async () => {
    const { engine } = await waiting()
    const first = dial(engine)
    const second = dial(engine)

    first.hello(5)
    second.hello(5)
    await settled()

    expect(first.answers()).toEqual([])
    expect(second.answers()).toEqual([])
  })

  it('gets no answer when the keeping fails, and is asked again by the next hello', async () => {
    const { epochs, engine } = await waiting()
    const first = dial(engine)
    first.hello(5)
    epochs.asks[0]?.fail()
    await settled()
    expect(first.answers()).toEqual([])

    const retry = dial(engine)
    retry.hello(5)
    epochs.asks[1]?.confirm()
    await settled()
    expect(retry.answers()).toEqual(['hello-reply'])
  })

  it('does not supersede the host in place for one that left meanwhile', async () => {
    const { epochs, engine } = await waiting()
    const current = dial(engine)
    current.hello(5)
    epochs.asks[0]?.confirm()
    await settled()

    const gone = dial(engine)
    gone.hello(6)
    gone.link.closed()
    epochs.asks[1]?.confirm()
    await settled()

    expect(current.answers()).toEqual(['hello-reply'])
    expect(gone.answers()).toEqual([])
  })

  it('is not accepted once the engine detaches', async () => {
    const { epochs, engine } = await waiting()
    const host = dial(engine)
    host.hello(5)
    await engine.detach({ graceMs: 0 })
    epochs.asks[0]?.confirm()
    await settled()

    expect(host.answers()).toEqual([])
  })
})
