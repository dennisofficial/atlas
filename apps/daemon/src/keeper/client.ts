import { CallFailureError, ECallFailure } from '@dltech/atlas-protocol'

import { markDiskFull } from '../disk-full-mark'
import {
  answeredWithin,
  EPOCH_DEADLINE_MS,
  KeeperSilentError,
  SHUTDOWN_DEADLINE_MS,
  START_DEADLINE_MS,
  SYNC_DEADLINE_MS,
} from './deadline'
import { KeptProcess, type KeeperWire } from './kept-process'
import {
  EKeeperMessage,
  EKeeperRequest,
  type KeeperCapture,
  type KeeperMessage,
  type KeeperReply,
  type KeeperRequest,
} from './protocol'

export type KeeperSpawn = {
  id: string
  cmd: readonly string[]
  cwd?: string | undefined
  env: Record<string, string | undefined>
  input?: boolean | undefined
  capture: KeeperCapture
  meta: unknown
}

type Waiting = { resolve(reply: KeeperReply): void; reject(error: Error): void }

const definedEnv = (env: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]])),
  )

export class Keeper implements KeeperWire {
  generation = ''
  epoch = 0
  confirmMs = START_DEADLINE_MS
  private readonly processes = new Map<string, KeptProcess>()
  private readonly waiting = new Map<number, Waiting>()
  private lastReq = 0
  private gone: Error | null = null
  private ownedElsewhere = false

  constructor(
    private readonly link: {
      send(request: KeeperRequest): void
      close(): void
      closed: Promise<void>
      durable: boolean
    },
  ) {}

  get durable(): boolean {
    return this.link.durable
  }

  send(request: KeeperRequest): void {
    this.link.send(request)
  }

  ask(
    build: (req: number) => KeeperRequest,
    apply?: (reply: KeeperReply) => void,
    options?: { deadlineMs?: number | undefined },
  ): Promise<KeeperReply> {
    if (this.gone !== null) return Promise.reject(this.gone)
    this.lastReq += 1
    const req = this.lastReq
    const answered = new Promise<KeeperReply>((resolve, reject) => {
      const handleReply = (reply: KeeperReply): void => {
        apply?.(reply)
        resolve(reply)
      }
      this.waiting.set(req, { resolve: handleReply, reject })
    })
    this.link.send(build(req))
    return answeredWithin({ answered, deadlineMs: options?.deadlineMs })
  }

  confirm(
    build: (req: number) => KeeperRequest,
    apply?: (reply: KeeperReply) => void,
  ): Promise<KeeperReply> {
    return this.ask(build, apply, { deadlineMs: this.confirmMs })
  }

  async load(args?: { deadlineMs?: number | undefined }): Promise<boolean> {
    const reply = await this.ask(
      (req) => ({ type: EKeeperRequest.Claim, req }),
      (claimed) => {
        this.epoch = claimed.epoch ?? 0
        for (const state of claimed.processes ?? []) {
          this.processes.set(state.id, KeptProcess.adopt(this, state))
        }
      },
      args,
    ).catch((error: unknown) => {
      if (!this.ownedElsewhere) throw error
      throw new Error('another daemon owns the keeper', { cause: error })
    })
    return reply.adopted === true
  }

  async keepEpoch(epoch: number, args?: { deadlineMs?: number | undefined }): Promise<void> {
    await this.ask(
      (req) => ({ type: EKeeperRequest.KeepEpoch, req, epoch }),
      () => {
        this.epoch = epoch
      },
      { deadlineMs: args?.deadlineMs ?? EPOCH_DEADLINE_MS },
    )
  }

  all(): KeptProcess[] {
    return [...this.processes.values()]
  }

  find(id: string): KeptProcess | undefined {
    return this.processes.get(id)
  }

  async spawn(args: KeeperSpawn): Promise<KeptProcess> {
    const { id, meta } = args
    const input = args.input === true
    const held = this.processes.get(id)
    if (held?.running === true) {
      throw new CallFailureError({
        code: ECallFailure.AlreadyExists,
        message: `a process ${id} is already running`,
      })
    }
    if (held !== undefined) this.release(id)
    const kept = new KeptProcess(this, { id, meta, input })
    this.processes.set(id, kept)
    const reply = await this.confirm(
      (req) => ({
        type: EKeeperRequest.Spawn,
        req,
        id,
        cmd: [...args.cmd],
        ...(args.cwd === undefined ? {} : { cwd: args.cwd }),
        env: definedEnv(args.env),
        input,
        capture: args.capture,
        meta,
      }),
      (started) => {
        kept.pid = started.pid ?? 0
      },
    ).catch((error: unknown) => {
      if (error instanceof KeeperSilentError && this.processes.get(id) === kept) this.release(id)
      throw error
    })
    if (reply.error !== undefined || reply.pid === undefined) {
      if (this.processes.get(id) === kept) this.processes.delete(id)
      throw new CallFailureError({
        code: ECallFailure.SpawnFailed,
        message: reply.error ?? 'the keeper did not start the process',
      })
    }
    return kept
  }

  release(id: string): void {
    const kept = this.processes.get(id)
    if (kept === undefined) return
    this.processes.delete(id)
    kept.release()
  }

  async sync(args?: { deadlineMs?: number | undefined }): Promise<void> {
    await this.ask((req) => ({ type: EKeeperRequest.Sync, req }), undefined, {
      deadlineMs: args?.deadlineMs ?? SYNC_DEADLINE_MS,
    })
  }

  async shutdown(args?: { deadlineMs?: number | undefined }): Promise<void> {
    const left = this.ask((req) => ({ type: EKeeperRequest.Shutdown, req }))
      .catch(() => undefined)
      .then(() => this.link.closed)
    await answeredWithin({
      answered: left,
      deadlineMs: args?.deadlineMs ?? SHUTDOWN_DEADLINE_MS,
    })
  }

  close(): void {
    this.link.close()
  }

  receive(message: KeeperMessage): void {
    switch (message.type) {
      case EKeeperMessage.Greeting:
        this.generation = message.generation
        return
      case EKeeperMessage.Reply:
        this.waiting.get(message.req)?.resolve(message)
        this.waiting.delete(message.req)
        return
      case EKeeperMessage.Data:
        this.started(message.id)?.receive({
          stream: message.stream,
          bytes: Buffer.from(message.data, 'base64'),
          end: message.end,
        })
        return
      case EKeeperMessage.Grew:
        if (message.diskFullAt !== undefined) markDiskFull(message.diskFullAt)
        this.started(message.id)?.grow(message)
        return
      case EKeeperMessage.Exit:
        this.started(message.id)?.end(message.exit)
        return
      case EKeeperMessage.Owned:
        this.ownedElsewhere = true
        return
    }
  }

  fail(error: Error): void {
    this.gone = error
    for (const waiting of this.waiting.values()) waiting.reject(error)
    this.waiting.clear()
  }

  private started(id: string): KeptProcess | undefined {
    const kept = this.processes.get(id)
    return kept?.pid === 0 ? undefined : kept
  }
}
