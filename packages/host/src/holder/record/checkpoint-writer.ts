import {
  MIN_CHECKPOINT_EVENTS,
  childSummaryOf,
  encodeHostStateWith,
  shouldCheckpoint,
  type HostState,
  type LogHead,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { HostTimers } from '../ports'
import { nativeSha256Hex } from './native-hash'

export const CHECKPOINT_FLUSH_CAP_MS = 2000

export enum ECheckpointReason {
  Claim = 'claim',
  Edit = 'edit',
  TurnEnd = 'turn-end',
  Drain = 'drain',
  Release = 'release',
  ChildEnd = 'child-end',
}

export type CheckpointSource = {
  hostState(): HostState
  currentHead(): LogHead
}

export type CheckpointWriterArgs = {
  plane: ControlPlane
  threadId: string
  epoch: number
  foldVersion: string
  source: CheckpointSource
  timers: HostTimers
  loadedAtSeq?: number | undefined
  log?: LogPort | undefined
}

export class CheckpointWriter {
  private lastAtSeq: number
  private eventsSince = 0
  private bytesSince = 0
  private inflight: Promise<void> | undefined
  private again = false
  private readonly warned = new Set<string>()

  constructor(private readonly args: CheckpointWriterArgs) {
    this.lastAtSeq = args.loadedAtSeq ?? 0
  }

  onCommitted(args: { events: number; bytes: number }): void {
    this.eventsSince += args.events
    this.bytesSince += args.bytes
    const state = this.args.source.hostState()
    const head = this.args.source.currentHead()
    if (
      shouldCheckpoint({
        lastAtSeq: this.lastAtSeq,
        head,
        eventsSince: this.eventsSince,
        bytesSince: this.bytesSince,
        totalEvents: state.eventsFolded,
      })
    ) {
      this.schedule()
    }
  }

  request(reason: ECheckpointReason): void {
    const state = this.args.source.hostState()
    if (reason !== ECheckpointReason.ChildEnd && state.eventsFolded < MIN_CHECKPOINT_EVENTS) return
    if (this.args.source.currentHead().seq <= this.lastAtSeq) return
    this.schedule()
  }

  async flush(args: { capMs: number }): Promise<void> {
    const running = this.inflight
    if (running === undefined) return
    const { timers } = this.args
    let timer: unknown
    const capped = new Promise<void>((resolve) => {
      timer = timers.setTimeout(resolve, args.capMs)
    })
    try {
      await Promise.race([running, capped])
    } finally {
      timers.clearTimeout(timer)
    }
  }

  private schedule(): void {
    if (this.inflight !== undefined) {
      this.again = true
      return
    }
    this.inflight = this.run()
      .catch((error: unknown) => this.warnFailure(error))
      .finally(() => {
        this.inflight = undefined
        if (!this.again) return
        this.again = false
        this.request(ECheckpointReason.TurnEnd)
      })
  }

  private async run(): Promise<void> {
    const { source, plane } = this.args
    const state = source.hostState()
    const head = source.currentHead()
    if (state.atSeq !== head.seq || state.atSeq <= this.lastAtSeq) return
    const encoded = encodeHostStateWith({ state, sha256: nativeSha256Hex })
    if ('oversize' in encoded) {
      this.warnOnce({
        key: 'oversize',
        message: `the host state of ${this.args.threadId} is ${encoded.bytes} bytes; no checkpoint is written`,
      })
      return
    }
    try {
      const result = await plane.writeCheckpoint({
        threadId: this.args.threadId,
        atSeq: state.atSeq,
        headHash: head.hash,
        foldVersion: this.args.foldVersion,
        digest: encoded.digest,
        state: encoded.json,
        stateBytes: encoded.bytes,
        eventsFolded: state.eventsFolded,
        ...childSummaryOf(state),
        epoch: this.args.epoch,
      })
      if (result.refusal !== undefined) {
        this.warnOnce({
          key: result.refusal,
          message: `the checkpoint of ${this.args.threadId} was refused: ${result.refusal}`,
        })
        return
      }
      this.lastAtSeq = Math.max(this.lastAtSeq, state.atSeq)
      this.eventsSince = Math.max(0, source.currentHead().seq - this.lastAtSeq)
      this.bytesSince = 0
    } catch (error) {
      this.warnFailure(error)
    }
  }

  private warnFailure(error: unknown): void {
    this.args.log?.warn({
      source: 'holder.checkpoint',
      message: `writing the checkpoint of ${this.args.threadId} failed`,
      ...logFieldsOf({ error }),
    })
  }

  private warnOnce(args: { key: string; message: string }): void {
    if (this.warned.has(args.key)) return
    this.warned.add(args.key)
    this.args.log?.warn({ source: 'holder.checkpoint', message: args.message })
  }
}
