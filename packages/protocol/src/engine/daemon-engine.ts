import {
  EDaemonErrorKind,
  type AnswerFrame,
  type CancelScopeFrame,
  type DaemonFrame,
  type HostFrame,
} from '../frames'
import { daemonEventSchema, type DaemonEvent } from '../ops'
import { daemonTokenMatches } from './auth'
import {
  ECloseCode,
  opsOf,
  type DaemonEngineArgs,
  type EngineConnection,
  type EngineLink,
} from './connection'
import { detachCalls } from './detach-calls'
import type { DaemonGroup } from './group'
import { CallLedger, type LedgerOutcome } from './ledger'
import { helloReplyOf } from './hello-reply'
import { ExecutingCalls } from './live-call'
import { parseHostFrame } from './parse-host-frame'
import { rejectPeer, sendErrorFrame, sendFrame, type Peer } from './peer-frames'

type CallFrame = Exclude<HostFrame, { kind: 'hello' } | { kind: 'ping' } | { kind: 'answer' }>

type DispatchFrame = Exclude<CallFrame, { kind: 'cancel-scope' }>

export class DaemonEngine {
  private readonly ledger: CallLedger
  private readonly executing = new ExecutingCalls()
  private readonly groups: readonly DaemonGroup[]
  private current: Peer | null = null

  constructor(private readonly args: DaemonEngineArgs) {
    this.groups = args.groups.map((factory) => factory({ publish: (event) => this.publish(event) }))
    this.ledger = new CallLedger({
      store: args.store,
      bootId: args.bootId,
      ops: opsOf(this.groups),
      publish: (event) => this.publish(event),
      onFault: args.onFault,
      onRunning: (promise, kind) => this.executing.track(promise, kind),
      epochs: args.epochs,
    })
  }

  async open(args?: { resumeCalls?: boolean | undefined }): Promise<void> {
    if (args?.resumeCalls === true) await this.ledger.resume()
    for (const group of this.groups) group.resumed?.()
    await this.ledger.open()
  }

  runCount(): number {
    return this.ledger.runCount()
  }

  drain(args: { deadlineMs: number }): Promise<boolean> {
    return this.executing.settled(args.deadlineMs)
  }

  async stop(): Promise<void> {
    this.ledger.abortAll()
    for (const group of this.groups) await group.stop?.()
  }

  async detach(args: { graceMs: number; dispatchMs?: number | undefined }): Promise<void> {
    if (this.current !== null) this.disconnect(this.current)
    await detachCalls({ ...args, executing: this.executing, ledger: this.ledger })
    for (const group of this.groups) {
      if (group.detach === undefined) await group.stop?.()
      else await group.detach()
    }
  }

  connect(connection: EngineConnection): EngineLink {
    const peer: Peer = { connection, epoch: null, live: true }
    return {
      receive: (text) => this.receive({ peer, text }),
      closed: () => this.disconnect(peer),
    }
  }

  private publish(event: DaemonEvent): void {
    const peer = this.current
    if (peer === null) return
    const parsed = daemonEventSchema.safeParse(event)
    if (!parsed.success) {
      this.args.onFault({ error: new Error(`invalid event: ${parsed.error.message}`) })
      return
    }
    this.send({ peer, frame: { kind: 'event', event: parsed.data } })
  }

  private send(args: { peer: Peer; frame: DaemonFrame }): void {
    sendFrame({ onFault: this.args.onFault, peer: args.peer, frame: args.frame })
  }

  private error(args: {
    peer: Peer
    errorKind: EDaemonErrorKind
    message: string
    key?: string | undefined
  }): void {
    sendErrorFrame({ onFault: this.args.onFault, ...args })
  }

  private reject(args: {
    peer: Peer
    code: ECloseCode
    errorKind: EDaemonErrorKind
    message: string
  }): void {
    rejectPeer({ onFault: this.args.onFault, ...args })
  }

  private receive(args: { peer: Peer; text: string }): void {
    const { peer } = args
    if (!peer.live) return
    const frame = this.parse(args)
    if (frame === null) return
    if (frame.kind === 'hello') {
      this.hello({ peer, frame })
      return
    }
    if (peer.epoch === null) {
      this.error({ peer, errorKind: EDaemonErrorKind.Unauthenticated, message: 'hello first' })
      return
    }
    if (frame.kind === 'ping') {
      this.send({ peer, frame: { kind: 'pong', runs: this.ledger.runCount() } })
      return
    }
    if (frame.kind === 'answer') {
      void this.answer({ peer, frame }).catch((error: unknown) => {
        this.args.onFault({ key: frame.key, error })
      })
      return
    }
    const key = 'key' in frame ? frame.key : undefined
    if (frame.epoch !== peer.epoch) {
      this.error({
        peer,
        ...(key === undefined ? {} : { key }),
        errorKind: EDaemonErrorKind.InvalidFrame,
        message: `frame epoch ${frame.epoch} differs from the hello epoch ${peer.epoch}`,
      })
      return
    }
    void this.call({ peer, frame }).catch((error: unknown) => {
      this.args.onFault({ ...(key === undefined ? {} : { key }), error })
      this.error({
        peer,
        ...(key === undefined ? {} : { key }),
        errorKind: EDaemonErrorKind.Internal,
        message: 'internal error',
      })
    })
  }

  private parse(args: { peer: Peer; text: string }): HostFrame | null {
    const parsed = parseHostFrame(args.text)
    if (parsed.ok) return parsed.frame
    const { ok: _, ...refusal } = parsed
    this.error({ peer: args.peer, ...refusal })
    return null
  }

  private hello(args: { peer: Peer; frame: Extract<HostFrame, { kind: 'hello' }> }): void {
    const { peer, frame } = args
    const tokenOk = daemonTokenMatches({ want: this.args.token, token: frame.token })
    if (!tokenOk) {
      this.reject({
        peer,
        code: ECloseCode.Unauthenticated,
        errorKind: EDaemonErrorKind.Unauthenticated,
        message: 'bad token',
      })
      return
    }
    const accepted = this.ledger.hello({ epoch: frame.epoch })
    if (!accepted.ok) {
      this.reject({
        peer,
        code: ECloseCode.Superseded,
        errorKind: accepted.errorKind,
        message: accepted.message,
      })
      return
    }
    const previous = this.current
    if (previous !== null && previous !== peer) {
      this.ledger.detachOwner({ owner: previous })
      this.reject({
        peer: previous,
        code: ECloseCode.Superseded,
        errorKind: EDaemonErrorKind.StaleEpoch,
        message: 'superseded',
      })
      for (const group of this.groups) group.onDisconnect?.()
    }
    peer.epoch = frame.epoch
    this.current = peer
    this.send({ peer, frame: helloReplyOf(this.args) })
    this.send({
      peer,
      frame: {
        kind: 'health',
        bootId: this.args.bootId,
        version: this.args.version,
        ...this.args.health(),
      },
    })
    for (const group of this.groups) group.onConnect?.({ epoch: frame.epoch })
  }

  private async answer(args: { peer: Peer; frame: AnswerFrame }): Promise<void> {
    const state = await this.ledger.answer({ key: args.frame.key })
    this.send({ peer: args.peer, frame: { kind: 'answered', key: args.frame.key, state } })
  }

  private async call(args: { peer: Peer; frame: CallFrame }): Promise<void> {
    const { peer, frame } = args
    if (frame.kind === 'cancel-scope') {
      await this.cancelScope({ peer, frame })
      return
    }
    const outcome = await this.dispatch({ peer, frame })
    if (outcome.ok) {
      if (frame.kind === 'ack') this.send({ peer, frame: { kind: 'acked', key: frame.key } })
      return
    }
    this.error({ peer, key: frame.key, errorKind: outcome.errorKind, message: outcome.message })
  }

  private async cancelScope(args: { peer: Peer; frame: CancelScopeFrame }): Promise<void> {
    const outcome = await this.ledger.cancelScope({
      scope: args.frame.scope,
      epoch: args.frame.epoch,
    })
    if (!outcome.ok) {
      this.error({ peer: args.peer, errorKind: outcome.errorKind, message: outcome.message })
      return
    }
    this.send({
      peer: args.peer,
      frame: {
        kind: 'scope-cancelled',
        scope: args.frame.scope,
        cancelled: [...outcome.cancelled],
      },
    })
  }

  private dispatch(args: { peer: Peer; frame: DispatchFrame }): Promise<LedgerOutcome> {
    const { peer, frame } = args
    if (frame.kind === 'ack') return this.ledger.ack({ key: frame.key, epoch: frame.epoch })
    if (frame.kind === 'cancel')
      return Promise.resolve(this.ledger.cancel({ key: frame.key, epoch: frame.epoch }))
    return this.ledger.run({
      key: frame.key,
      epoch: frame.epoch,
      op: frame.op,
      owner: peer,
      fromOffset: frame.fromOffset ?? 0,
      onReply: (state) => this.send({ peer, frame: { kind: 'run-reply', key: frame.key, state } }),
      sink: {
        output: ({ offset, bytes }) =>
          this.send({
            peer,
            frame: {
              kind: 'output',
              key: frame.key,
              offset,
              bytes: Buffer.from(bytes).toString('base64'),
            },
          }),
        result: ({ result }) =>
          this.send({ peer, frame: { kind: 'result', key: frame.key, result } }),
      },
    })
  }

  private disconnect(peer: Peer): void {
    peer.live = false
    this.ledger.detachOwner({ owner: peer })
    if (this.current !== peer) return
    this.current = null
    for (const group of this.groups) group.onDisconnect?.()
  }
}
