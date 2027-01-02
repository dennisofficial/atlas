import type { OomMemory } from '@dltech/atlas-core'
import {
  CallFailureError,
  ECallFailure,
  type DaemonEvent,
  type ShellInfo,
  type ShellsLaunchOp,
} from '@dltech/atlas-protocol'

import { KeeperSilentError } from '../../keeper/deadline'
import type { KeptProcess } from '../../keeper/kept-process'
import { ECaptureKind } from '../../keeper/protocol'
import type { ManagedExit } from '../../process/managed'
import { keeperOf, type DaemonOpsDeps } from '../deps'
import { EProcessKind, keptOf, metaOf, shellProcessId, type ShellMeta } from '../kept-meta'
import { oomRecorderOf } from '../oom/recorder'
import { exitStatusOf } from './exit-status'
import { ShellRecord, ShellStore } from './state'

export type ShellEntry = {
  record: ShellRecord
  process: KeptProcess
  meta: ShellMeta
}

export type ExecHold = {
  key: string
  command: string
  process: KeptProcess
  detach(): void
}

export type AdoptAnswer = { adopted: true; info: ShellInfo } | { adopted: false }

export type AdoptRequest = {
  shellId: string
  answer(answer: AdoptAnswer): void
}

export type ExecOffer = (request: AdoptRequest) => void

const notFound = (shellId: string): CallFailureError =>
  new CallFailureError({
    code: ECallFailure.NotFound,
    message: `no shell with id ${shellId}`,
  })

export class ShellsRegistry {
  readonly store: ShellStore
  readonly running = new Map<string, ShellEntry>()
  readonly offers = new Map<string, ExecOffer>()
  private readonly claimed = new Set<string>()
  private publisher: ((event: DaemonEvent) => void) | null = null

  constructor(private readonly deps: DaemonOpsDeps) {
    this.store = new ShellStore(deps)
    this.restore()
  }

  attach(publish: (event: DaemonEvent) => void): void {
    this.publisher = publish
  }

  publish(event: DaemonEvent): void {
    this.publisher?.(event)
  }

  shellOf(shellId: string): ShellRecord {
    const record = this.store.get(shellId)
    if (record === undefined) throw notFound(shellId)
    return record
  }

  launchedBy(args: { shellId: string; key: string }): ShellInfo | null {
    const process = keeperOf(this.deps).find(shellProcessId(args.shellId))
    if (process === undefined) return null
    if (metaOf({ process, kind: EProcessKind.Shell })?.key !== args.key) return null
    return this.store.get(args.shellId)?.info() ?? null
  }

  async launch(args: { op: ShellsLaunchOp; key: string }): Promise<ShellInfo> {
    const { op, key } = args
    if (this.taken(op.shellId)) {
      throw new CallFailureError({
        code: ECallFailure.AlreadyExists,
        message: `a shell with id ${op.shellId} already exists`,
      })
    }
    this.claimed.add(op.shellId)
    try {
      const record = new ShellRecord({ shellId: op.shellId, command: op.command, pid: 0 })
      const meta: ShellMeta = {
        kind: EProcessKind.Shell,
        shellId: op.shellId,
        key,
        command: op.command,
        startedAt: record.startedAt,
        limitBytes: op.outputLimitBytes ?? null,
        ...(op.timeoutMs === undefined ? {} : { timeoutAt: Date.now() + op.timeoutMs }),
      }
      const process = await keeperOf(this.deps).spawn({
        id: shellProcessId(op.shellId),
        cmd: ['bash', '-c', op.command],
        cwd: op.cwd,
        env: { ...this.deps.env, ...op.env },
        input: op.input === true,
        capture: {
          kind: ECaptureKind.File,
          path: this.store.outputPath(op.shellId),
          ...(op.outputLimitBytes === undefined ? {} : { limitBytes: op.outputLimitBytes }),
        },
        meta,
      })
      record.pid = process.pid
      this.store.add(record)
      this.track({ record, process, meta })
      return record.info()
    } finally {
      this.claimed.delete(op.shellId)
    }
  }

  async adopt(args: { execKey: string; shellId: string }): Promise<AdoptAnswer> {
    const offer = this.offers.get(args.execKey)
    if (offer === undefined) return { adopted: false }
    return await new Promise<AdoptAnswer>((resolve) =>
      offer({ shellId: args.shellId, answer: resolve }),
    )
  }

  async handOver(args: {
    shellId: string
    hold: ExecHold
  }): Promise<{ info: ShellInfo; lost: boolean } | null> {
    const { shellId, hold } = args
    if (this.taken(shellId)) return null
    this.claimed.add(shellId)
    try {
      const record = new ShellRecord({ shellId, command: hold.command, pid: hold.process.pid })
      const meta: ShellMeta = {
        kind: EProcessKind.Shell,
        shellId,
        key: hold.key,
        command: hold.command,
        startedAt: record.startedAt,
        limitBytes: null,
      }
      const { lost } = await hold.process.redirect({
        capture: { kind: ECaptureKind.File, path: this.store.outputPath(shellId) },
        meta,
      })
      this.store.add(record)
      this.track({ record, process: hold.process, meta })
      hold.detach()
      return { info: record.info(), lost }
    } catch (error) {
      if (error instanceof KeeperSilentError) {
        keeperOf(this.deps).release(hold.process.id)
        throw error
      }
      console.error(`atlas-daemon could not background shell ${shellId}: ${String(error)}`)
      return null
    } finally {
      this.claimed.delete(shellId)
    }
  }

  async kill(shellId: string): Promise<ShellInfo> {
    const record = this.shellOf(shellId)
    const entry = this.running.get(shellId)
    if (entry === undefined) return record.info()
    this.note({ entry, change: { killed: true } })
    entry.process.kill()
    await new Promise<void>((resolve) => record.onEnd(() => resolve()))
    return record.info()
  }

  async stop(): Promise<void> {
    this.store.clearAll()
    await Promise.all([...this.running.keys()].map((shellId) => this.kill(shellId)))
  }

  async detach(): Promise<void> {
    this.store.clearAll()
  }

  private taken(shellId: string): boolean {
    return this.claimed.has(shellId) || this.store.get(shellId) !== undefined
  }

  private restore(): void {
    const kept = keptOf({ keeper: keeperOf(this.deps), kind: EProcessKind.Shell })
    for (const { process, meta } of kept) {
      const record = new ShellRecord({
        shellId: meta.shellId,
        command: meta.command,
        pid: process.pid,
        startedAt: meta.startedAt,
      })
      record.totalBytes = process.total
      this.store.add(record)
      if (meta.end === undefined) {
        this.track({ record, process, meta })
        continue
      }
      const { endedAt, ...end } = meta.end
      record.settle(end, endedAt)
    }
  }

  private note(args: { entry: ShellEntry; change: Partial<ShellMeta> }): void {
    args.entry.meta = { ...args.entry.meta, ...args.change }
    args.entry.process.setMeta(args.entry.meta)
  }

  private track(entry: ShellEntry): void {
    const { record, process, meta } = entry
    this.running.set(record.shellId, entry)
    process.onGrowth(() => this.grew(entry))
    if (meta.timeoutAt !== undefined) {
      this.store.setTimeoutFor({
        shellId: record.shellId,
        ms: Math.max(0, meta.timeoutAt - Date.now()),
        fire: () => {
          this.note({ entry, change: { timedOut: true } })
          process.kill()
        },
      })
    }
    void process.exit().then((exit) => this.finish({ entry, exit }))
  }

  private grew(entry: ShellEntry): void {
    const { record, process } = entry
    if (record.totalBytes === process.total) return
    record.totalBytes = process.total
    this.store.throttle({
      shellId: record.shellId,
      notify: () =>
        this.publish({
          type: 'shells.output',
          shellId: record.shellId,
          totalBytes: record.totalBytes,
        }),
    })
  }

  private finish(args: { entry: ShellEntry; exit: ManagedExit }): void {
    const { entry, exit } = args
    const { record } = entry
    this.running.delete(record.shellId)
    this.store.clearTimeoutFor(record.shellId)
    const memory: OomMemory | null = exit.oom
      ? oomRecorderOf(this.deps).command({
          processes: exit.oomKills,
          command: record.command,
          publish: (event) => this.publish(event),
        })
      : null
    const end = {
      status: exitStatusOf({
        oom: exit.oom,
        timedOut: entry.meta.timedOut === true,
        killed: entry.meta.killed === true,
        exitCode: exit.exitCode,
        signal: exit.signal,
      }),
      exitCode: exit.exitCode,
      signal: exit.signal,
      ...(memory === null ? {} : { memory }),
    }
    if (!record.settle(end)) return
    this.note({ entry, change: { end: { ...end, endedAt: record.endedAt } } })
    this.publish({ type: 'shells.ended', shellId: record.shellId, info: record.info() })
  }
}

const registries = new WeakMap<DaemonOpsDeps, ShellsRegistry>()

export const shellsRegistryOf = (deps: DaemonOpsDeps): ShellsRegistry => {
  const existing = registries.get(deps)
  if (existing !== undefined) return existing
  const created = new ShellsRegistry(deps)
  registries.set(deps, created)
  return created
}
