import { describe, expect, it } from 'bun:test'

import { RemoteCalls, systemTimers, type RemoteHello } from '../remote-calls'
import { fakePod, until } from './fake-pod'

const heardFrom = async (args: Parameters<typeof fakePod>[0]): Promise<RemoteHello> => {
  const pod = fakePod(args)
  let heard: RemoteHello | undefined
  const calls = new RemoteCalls({
    sessionId: 's-hello-version',
    token: 'token',
    connector: pod.connector,
    timers: { ...systemTimers, random: () => 0 },
    pingMs: 600_000,
    handshakeMs: 5_000,
    onFenced: () => {},
  })
  calls.onReady((hello) => {
    heard = hello
  })
  calls.open({ epoch: 1 })
  await until(() => pod.daemon.waiting)
  await pod.open()
  await until(() => heard !== undefined)
  calls.close()
  if (heard === undefined) throw new Error('no hello arrived')
  return heard
}

describe('the link hello', () => {
  it('carries the daemon version and its protocol range to the ready listener', async () => {
    const hello = await heardFrom({ protocol: { protocol: 8, minProtocol: 7 } })

    expect(hello).toEqual({
      bootId: 'boot-a',
      restart: false,
      version: 'fake',
      protocol: 8,
      minProtocol: 7,
    })
  })

  it('omits the protocol range for a daemon that does not report one', async () => {
    const hello = await heardFrom({})

    expect(hello).toEqual({ bootId: 'boot-a', restart: false, version: 'fake' })
  })
})
