import { Sema } from 'async-sema'

import { contextFileKindOf, contextMediaKindOf, contextMimeOf } from '@dltech/atlas-core'
import type {
  ContextContentStore,
  ContextFileRow,
  ContextFileWrite,
  ControlPlane,
} from '@dltech/atlas-control'
import {
  ESpan,
  logFieldsOf,
  spanWith,
  type LogPort,
  type SpanHandle,
  type TracePort,
} from '@dltech/atlas-observability'

import { newKey, type RemoteCalls } from '../../calls/remote-calls'
import { DaemonFileSystemPort } from '../../calls/ports/filesystem'
import { DaemonProcessPort } from '../../calls/ports/process'
import { pooledMap } from '../crew/pooled-map'
import { contextFilePathOf, scanContextDir, type ScannedFile } from './daemon-context'

const WATCH_DEBOUNCE_MS = 1000
const PRESIGN_PUT_TTL_MS = 15 * 60 * 1000
const UPLOADS_AT_ONCE = 8
const COMMIT_TRANSACTIONS_AT_ONCE = 2

export enum EContextMirrorPhase {
  Scan = 'scan',
  Upload = 'upload',
  Store = 'store',
  Announce = 'announce',
}

export type ContextMirrorArgs = {
  sessionId: string
  root: string
  plane: ControlPlane
  content: ContextContentStore
  remoteCalls: RemoteCalls
  announce(paths: readonly string[]): Promise<void>
  log?: LogPort | undefined
  trace?: TracePort | undefined
  now(): number
}

type StoredFile = { path: string; sha256: string; size: number }

const isStale = (args: { file: ScannedFile; row: ContextFileRow | undefined }): boolean => {
  const { file, row } = args
  if (row === undefined || row.size !== file.size || row.mtimeMs !== file.mtimeMs) return true
  if (row.mime !== contextMimeOf(file.path)) return true
  const mediaKind = contextMediaKindOf(file.path)
  return mediaKind !== null && row.kind !== mediaKind
}

export class ContextMirror {
  private readonly args: ContextMirrorArgs
  private readonly watchId: string
  private readonly files: DaemonFileSystemPort
  private readonly processes: DaemonProcessPort
  private readonly commits = new Sema(COMMIT_TRANSACTIONS_AT_ONCE)
  private readonly storing = new Map<string, Promise<void>>()
  private turning: Promise<void> | undefined
  private queued = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private arming: Promise<void> | undefined
  private unsubscribe: (() => void) | undefined
  private stopped = false

  constructor(args: ContextMirrorArgs) {
    this.args = args
    this.watchId = `context-${args.sessionId}`
    this.files = new DaemonFileSystemPort({ calls: args.remoteCalls })
    this.processes = new DaemonProcessPort({ calls: args.remoteCalls })
  }

  start(): void {
    if (this.unsubscribe !== undefined) return
    this.unsubscribe = this.args.remoteCalls.onEvent((frame) => {
      if (frame.event.type !== 'watch.changed') return
      if (frame.event.watchId !== this.watchId) return
      this.schedule()
    })
    this.arm()
    void this.rescanNow()
  }

  quiesce(): void {
    if (this.stopped) return
    this.stopped = true
    this.queued = false
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.clearTimer()
  }

  async stop(): Promise<void> {
    this.quiesce()
    await this.arming
    await this.disarm()
    await this.turning
  }

  rescanNow(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    this.queued = true
    if (this.turning === undefined) this.turning = this.turn()
    return this.turning
  }

  private async turn(): Promise<void> {
    try {
      while (this.queued && !this.stopped) {
        this.queued = false
        await this.rescan().catch((error: unknown) =>
          this.fail({ phase: EContextMirrorPhase.Scan, error }),
        )
      }
    } finally {
      this.turning = undefined
    }
  }

  private schedule(): void {
    if (this.stopped) return
    this.clearTimer()
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.rescanNow()
    }, WATCH_DEBOUNCE_MS)
  }

  private rescan(): Promise<void> {
    return spanWith(this.args.trace, {
      name: ESpan.ContextMirror,
      root: true,
      run: (span) => this.rescanWithin(span),
    })
  }

  private async rescanWithin(span: SpanHandle): Promise<void> {
    const scan = await scanContextDir({ processes: this.processes, root: this.args.root })
    if (scan.missing) return span.set({ files: 0, extra: { 'mirror.missing': true } })
    const rows = await this.args.plane.listContextFiles({ sessionId: this.args.sessionId })
    const byPath = new Map(rows.map((row) => [row.path, row]))
    const scannedPaths = new Set(scan.files.map((file) => file.path))
    const changed = scan.files.filter((file) => isStale({ file, row: byPath.get(file.path) }))
    const gone = rows.map((row) => row.path).filter((path) => !scannedPaths.has(path))
    const removed = scan.complete ? gone : []
    span.set({
      files: scan.files.length,
      extra: {
        'mirror.changed': changed.length,
        'mirror.removed': removed.length,
        'mirror.capped': scan.capped,
      },
    })
    const published = await pooledMap({
      items: changed,
      limit: UPLOADS_AT_ONCE,
      work: async (file) => (this.stopped ? undefined : this.publish(file)),
    })
    if (this.stopped) return
    const mirrored = published.filter((path) => path !== undefined)
    if (removed.length > 0) {
      await this.args.plane.removeContextFiles({ sessionId: this.args.sessionId, paths: removed })
    }
    const touched = [...mirrored, ...removed]
    if (touched.length === 0) return
    await this.args
      .announce(touched)
      .catch((error: unknown) => this.fail({ phase: EContextMirrorPhase.Announce, error }))
  }

  private async publish(file: ScannedFile): Promise<string | undefined> {
    const path = contextFilePathOf({ root: this.args.root, path: file.path })
    const write = await this.mirror(file, path).catch((error: unknown) => {
      this.fail({ phase: EContextMirrorPhase.Upload, path: file.path, error })
      return undefined
    })
    if (write === undefined) return undefined
    await this.commits.acquire()
    try {
      const committed = await this.args.plane.commitContextFile({
        sessionId: this.args.sessionId,
        write,
        content: this.args.content,
      })
      return committed ? write.path : undefined
    } catch (error: unknown) {
      this.fail({ phase: EContextMirrorPhase.Store, path: file.path, error })
      return undefined
    } finally {
      this.commits.release()
    }
  }

  private async mirror(file: ScannedFile, path: string): Promise<ContextFileWrite> {
    const digest = await this.files.digestFile({ path })
    await this.storeInTurn({ path, sha256: digest.sha256, size: digest.size })
    return {
      path: file.path,
      digest: digest.sha256,
      size: digest.size,
      mime: contextMimeOf(file.path),
      kind: contextFileKindOf({ path: file.path, head: digest.head }),
      mtimeMs: file.mtimeMs,
    }
  }

  private async storeInTurn(args: StoredFile): Promise<void> {
    const { sha256 } = args
    const previous = this.storing.get(sha256) ?? Promise.resolve()
    const storing = previous.catch(() => undefined).then(() => this.storeMissing(args))
    this.storing.set(sha256, storing)
    try {
      await storing
    } finally {
      if (this.storing.get(sha256) === storing) this.storing.delete(sha256)
    }
  }

  private async storeMissing({ path, sha256, size }: StoredFile): Promise<void> {
    if (await this.args.content.exists({ hash: sha256 })) return
    const url = await this.args.content.presignPut({ hash: sha256, ttlMs: PRESIGN_PUT_TTL_MS })
    const put = await this.files.putFile({ path, url, size })
    if (put.sha256 === sha256) return
    await this.args.content.removing([sha256])
    throw new Error(`the store kept ${put.sha256} where the file hashes to ${sha256}`)
  }

  private arm(): void {
    if (this.stopped) return
    this.arming = this.args.remoteCalls
      .invoke({
        key: newKey(),
        op: {
          op: 'watch.start',
          watchId: this.watchId,
          roots: [this.args.root],
          debounceMs: WATCH_DEBOUNCE_MS,
        },
      })
      .then(() => undefined)
      .catch((error: unknown) => this.fail({ phase: EContextMirrorPhase.Scan, error }))
  }

  private async disarm(): Promise<void> {
    await this.args.remoteCalls
      .invoke({ key: newKey(), op: { op: 'watch.stop', watchId: this.watchId } })
      .catch(() => undefined)
  }

  private clearTimer(): void {
    if (this.timer === undefined) return
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private fail(args: {
    phase: EContextMirrorPhase
    path?: string | undefined
    digest?: string | undefined
    error: unknown
  }): void {
    this.args.log?.error({
      source: 'holder.context',
      message: `context mirror for ${this.args.sessionId} failed`,
      data: {
        sessionId: this.args.sessionId,
        phase: args.phase,
        path: args.path,
        digest: args.digest,
        at: this.args.now(),
      },
      ...logFieldsOf({ error: args.error }),
    })
  }
}
