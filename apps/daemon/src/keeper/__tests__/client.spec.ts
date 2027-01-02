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
  return { keeper, reqOf, sent }
}

describe('a process that took the id of a released one', () => {
  const replaced = async () => {
    const { keeper, reqOf, sent } = keeperOnWire()
    const spawn = () =>
      keeper.spawn({
        id: 'b',
        cmd: ['cat'],
        env: {},
        input: true,
        capture: { kind: ECaptureKind.Stream, windowBytes: 1024, lossless: true },
        meta: null,
      })
    const starting = spawn()
    keeper.receive({ type: EKeeperMessage.Reply, req: reqOf(EKeeperRequest.Spawn), pid: 7 })
    const first = await starting
    keeper.release('b')
    const next = spawn()
    const handleStarted = () =>
      keeper.receive({ type: EKeeperMessage.Reply, req: reqOf(EKeeperRequest.Spawn), pid: 8 })
    const data = (text: string, end: number) =>
      keeper.receive({
        type: EKeeperMessage.Data,
        id: 'b',
        stream: EOutputStream.Stdout,
        data: Buffer.from(text).toString('base64'),
        end,
      })
    return { keeper, sent, first, next, handleStarted, data }
  }

  it('hears nothing said about its id before it was started', async () => {
    const { keeper, next, handleStarted, data } = await replaced()
    data('old\n', 400)
    keeper.receive({ type: EKeeperMessage.Grew, id: 'b', total: 400, stored: 400, lost: false })
    keeper.receive({ type: EKeeperMessage.Exit, id: 'b', exit: EXITED })
    handleStarted()
    data('new\n', 4)
    const kept = await next

    const seen: string[] = []
    kept.onData(({ bytes }) => seen.push(Buffer.from(bytes).toString()))

    expect(seen).toEqual(['new\n'])
    expect(kept.total).toBe(0)
    expect(kept.running).toBe(true)
  })

  it('is sent nothing that the released one still says', async () => {
    const { sent, first, next, handleStarted } = await replaced()
    handleStarted()
    await next
    const before = sent.length

    expect(first.writeInput(new Uint8Array([1]))).toBe(false)
    first.closeInput()
    first.kill()
    first.killNow()
    first.setMeta({ stale: true })
    first.receive({ stream: EOutputStream.Stdout, bytes: new Uint8Array([1]), end: 900 })
    first.onData(() => undefined)
    void first.redirect({ capture: { kind: ECaptureKind.File, path: '/tmp/old' }, meta: null })
    first.release()

    expect(sent.slice(before)).toEqual([])
  })

  it('is not released by the failure of the start it replaced', async () => {
    const { keeper, reqOf } = keeperOnWire()
    const spawn = () =>
      keeper.spawn({
        id: 'b',
        cmd: ['true'],
        env: {},
        capture: { kind: ECaptureKind.Stream, windowBytes: 1024, lossless: false },
        meta: null,
      })
    const failing = spawn()
    const failed = reqOf(EKeeperRequest.Spawn)
    keeper.release('b')
    const replacing = spawn()
    const replacement = keeper.find('b')

    keeper.receive({ type: EKeeperMessage.Reply, req: failed, error: 'no such directory' })
    await expect(failing).rejects.toThrow('no such directory')

    expect(keeper.find('b')).toBe(replacement)
    keeper.receive({ type: EKeeperMessage.Reply, req: reqOf(EKeeperRequest.Spawn), pid: 8 })
    await replacing
  })
})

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
