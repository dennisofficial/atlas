import { describe, expect, it } from 'bun:test'

import { FrameQueue, sessionOverQueue, type DaemonSession } from '../../testing/client'
import { daemonToken } from '../auth'
import { MemoryCallStore } from '../call-store'
import { UNSUPPORTED_PROTECTION } from '../connection'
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

const engineKeeping = async (epochs: ReturnType<typeof keptEpochs>): Promise<DaemonEngine> => {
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
