import { describe, expect, it } from 'bun:test'

import { Keeper } from '../client'
import {
  ECaptureKind,
  EKeeperMessage,
  EKeeperRequest,
  EOutputStream,
  type KeeperProcessState,
  type KeeperRequest,
} from '../protocol'

const EXITED = { exitCode: 3, signal: null, oom: false, oomKills: 0 }

const running: KeeperProcessState = {
  id: 'a',
  pid: 100,
  meta: null,
  input: false,
  inputClosed: false,
  exit: null,
  total: 0,
  stored: 0,
  lost: false,
}

const keeperOnWire = () => {
  const sent: KeeperRequest[] = []
  const keeper = new Keeper({
    send: (request) => sent.push(request),
    close: () => undefined,
    closed: Promise.resolve(),
    durable: true,
  })
  const reqOf = (type: EKeeperRequest): number => {
    const found = sent.findLast((request) => request.type === type)
    if (found === undefined || !('req' in found)) throw new Error(`no ${type} was asked`)
    return found.req
  }
  return { keeper, reqOf }
}

describe('messages that arrive in the same read as a reply', () => {
  it('apply after the snapshot of the processes', async () => {
    const { keeper, reqOf } = keeperOnWire()
    const loading = keeper.load()
    keeper.receive({
      type: EKeeperMessage.Reply,
      req: reqOf(EKeeperRequest.Claim),
      processes: [running],
    })
    keeper.receive({
      type: EKeeperMessage.Data,
      id: 'a',
      stream: EOutputStream.Stdout,
      data: Buffer.from('late\n').toString('base64'),
      end: 5,
    })
    keeper.receive({ type: EKeeperMessage.Grew, id: 'a', total: 9, stored: 9, lost: false })
    keeper.receive({ type: EKeeperMessage.Exit, id: 'a', exit: EXITED })
    await loading

    const kept = keeper.find('a')
    const seen: string[] = []
    kept?.onData(({ bytes }) => seen.push(Buffer.from(bytes).toString()))
    expect(kept?.running).toBe(false)
    expect(kept?.stored).toBe(9)
    expect(seen).toEqual(['late\n'])
    expect(await kept?.exit()).toEqual(EXITED)
  })

  it('apply after a redirect reset the counters', async () => {
    const { keeper, reqOf } = keeperOnWire()
    const spawning = keeper.spawn({
      id: 'b',
      cmd: ['true'],
      env: {},
      capture: { kind: ECaptureKind.File, path: '/tmp/first' },
      meta: null,
    })
    keeper.receive({ type: EKeeperMessage.Reply, req: reqOf(EKeeperRequest.Spawn), pid: 7 })
    const kept = await spawning

    const moving = kept.redirect({
      capture: { kind: ECaptureKind.File, path: '/tmp/second' },
      meta: null,
    })
    keeper.receive({
      type: EKeeperMessage.Reply,
      req: reqOf(EKeeperRequest.Redirect),
      stored: 5,
      lost: false,
    })
    keeper.receive({ type: EKeeperMessage.Grew, id: 'b', total: 4, stored: 4, lost: false })

    expect(await moving).toEqual({ stored: 5, lost: false })
    expect(kept.stored).toBe(4)
  })
})
