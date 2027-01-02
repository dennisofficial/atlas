import { closeSync, existsSync, mkdirSync, openSync, rmSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'

import {
  ECaptureKind,
  EOutputStream,
  type CaptureCounters,
  type KeeperCapture,
  type OutputWindow,
} from './protocol'
import { TailWindow } from './tail-window'

type FileSpec = Extract<KeeperCapture, { kind: ECaptureKind.File }>

export type WriteChunk = (fd: number, bytes: Uint8Array) => number

export type Capture = {
  write(args: { stream: EOutputStream; bytes: Uint8Array }): void
  finish(): void
  counters(): CaptureCounters
  windowOf(stream: EOutputStream): OutputWindow | undefined
}

const isDiskFull = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOSPC'

class FileCapture implements Capture {
  private total = 0
  private stored = 0
  private lost = false
  private diskFullAt: number | undefined
  private fd: number | null
  private readonly window: TailWindow

  constructor(
    private readonly spec: FileSpec,
    private readonly handleFull: () => void,
    private readonly writeChunk: WriteChunk,
  ) {
    mkdirSync(dirname(spec.path), { recursive: true })
    this.fd = openSync(spec.path, 'a')
    this.window = new TailWindow({
      liveBytes: spec.limitBytes ?? Number.POSITIVE_INFINITY,
      tailBytes: spec.tailBytes ?? 0,
      send: (bytes) => this.append(bytes),
    })
  }

  write(args: { stream: EOutputStream; bytes: Uint8Array }): void {
    if (this.fd === null) return
    this.total += args.bytes.length
    this.window.write(args.bytes)
    const full = this.spec.limitBytes !== undefined && this.stored >= this.spec.limitBytes
    if (full && this.spec.killWhenFull === true) this.handleFull()
  }

  finish(): void {
    if (this.fd === null) return
    this.window.finish()
    closeSync(this.fd)
    this.fd = null
  }

  counters(): CaptureCounters {
    return {
      total: this.total,
      stored: this.stored,
      lost: this.lost,
      ...(this.diskFullAt === undefined ? {} : { diskFullAt: this.diskFullAt }),
    }
  }

  windowOf(): undefined {
    return undefined
  }

  private append(bytes: Uint8Array): void {
    const fd = this.fd
    if (fd === null || this.lost) return
    let rest = bytes
    while (rest.length > 0) {
      try {
        const written = this.writeChunk(fd, rest)
        this.stored += written
        rest = rest.subarray(written)
      } catch (error) {
        if (this.freedReserve(error)) continue
        this.lost = true
        console.error(`keeper lost output of ${this.spec.path}: ${String(error)}`)
        return
      }
    }
  }

  private freedReserve(error: unknown): boolean {
    if (!isDiskFull(error)) return false
    this.diskFullAt = Date.now()
    const reserve = this.spec.reservePath
    if (reserve === undefined || !existsSync(reserve)) return false
    rmSync(reserve, { force: true })
    return true
  }
}

const NEWLINE = 10

class WindowBuffer {
  private chunks: Uint8Array[] = []
  private size = 0
  private droppedLines = 0
  private partialHead = false

  constructor(private readonly limit: number) {}

  push(bytes: Uint8Array): void {
    this.chunks.push(new Uint8Array(bytes))
    this.size += bytes.length
    while (this.size > this.limit) this.evict()
  }

  read(): OutputWindow {
    return {
      data: Buffer.concat(this.chunks).toString('base64'),
      droppedLines: this.droppedLines,
      partialHead: this.partialHead,
    }
  }

  private evict(): void {
    const head = this.chunks[0]
    if (head === undefined) return
    const excess = this.size - this.limit
    const dropped = head.subarray(0, Math.min(excess, head.length))
    for (const byte of dropped) if (byte === NEWLINE) this.droppedLines += 1
    this.partialHead = dropped[dropped.length - 1] !== NEWLINE
    this.size -= dropped.length
    if (dropped.length === head.length) this.chunks.shift()
    else this.chunks[0] = head.subarray(dropped.length)
  }
}

class StreamCapture implements Capture {
  private total = 0
  private readonly windows: Record<EOutputStream, WindowBuffer>

  constructor(windowBytes: number) {
    this.windows = {
      [EOutputStream.Stdout]: new WindowBuffer(windowBytes),
      [EOutputStream.Stderr]: new WindowBuffer(windowBytes),
    }
  }

  write(args: { stream: EOutputStream; bytes: Uint8Array }): void {
    this.total += args.bytes.length
    this.windows[args.stream].push(args.bytes)
  }

  finish(): void {}

  counters(): CaptureCounters {
    return { total: this.total, stored: 0, lost: false }
  }

  windowOf(stream: EOutputStream): OutputWindow {
    return this.windows[stream].read()
  }
}

export const captureOf = (args: {
  spec: KeeperCapture
  handleFull: () => void
  writeChunk?: WriteChunk | undefined
}): Capture =>
  args.spec.kind === ECaptureKind.File
    ? new FileCapture(args.spec, args.handleFull, args.writeChunk ?? writeSync)
    : new StreamCapture(args.spec.windowBytes)
