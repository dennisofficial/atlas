export const MAX_READ_BYTES = 262_144

export const MAX_LINE_CHARS = 2_000

const MAX_UTF8_BYTES_PER_CHAR = 3

const CHARS_THAT_PROVE_A_CLIP = MAX_LINE_CHARS + 2

const KEPT_LINE_BYTES = CHARS_THAT_PROVE_A_CLIP * MAX_UTF8_BYTES_PER_CHAR

const NEWLINE = 0x0a

export enum EScan {
  Selected = 'selected',
  PastEnd = 'past-end',
}

export enum EStop {
  EndOfFile = 'end-of-file',
  LineLimit = 'line-limit',
  ByteLimit = 'byte-limit',
}

export type LineSelection = {
  kind: EScan.Selected
  lines: string[]
  stop: EStop
  clipped: number
  nextLine: number
}

export type LineScan = LineSelection | { kind: EScan.PastEnd; totalLines: number }

export type LineRange = { firstLine: number; limit: number }

const encoder = new TextEncoder()
const firstLineDecoder = new TextDecoder()
const lineDecoder = new TextDecoder('utf-8', { ignoreBOM: true })

const withoutCarriageReturn = (line: string): string =>
  line.endsWith('\r') ? line.slice(0, -1) : line

/** Selects a line range from the bytes of a file, fed in chunks of any size. A chunk can be reused after `push`. */
export class LineScanner {
  private readonly lines: string[] = []
  private held: Uint8Array[] = []
  private heldBytes = 0
  private lineIsOpen = false
  private lineNumber = 0
  private bytes = 0
  private clipped = 0

  constructor(private readonly range: LineRange) {}

  /** Returns the selection once it is complete, and then needs no more chunks. */
  push(chunk: Uint8Array): LineSelection | undefined {
    let at = 0
    for (;;) {
      const newline = chunk.indexOf(NEWLINE, at)
      if (newline === -1) {
        this.hold(chunk.subarray(at))
        return undefined
      }
      this.hold(chunk.subarray(at, newline))
      const stopped = this.closeLine()
      if (stopped !== undefined) return stopped
      at = newline + 1
    }
  }

  end(): LineScan {
    const stopped = this.lineIsOpen ? this.closeLine() : undefined
    if (stopped !== undefined) return stopped
    if (this.lines.length === 0) return { kind: EScan.PastEnd, totalLines: this.lineNumber }
    return { ...this.stopped(EStop.EndOfFile), nextLine: this.lineNumber + 1 }
  }

  private hold(bytes: Uint8Array): void {
    if (bytes.length === 0) return
    this.lineIsOpen = true
    if (this.lineNumber + 1 < this.range.firstLine) return
    const room = KEPT_LINE_BYTES - this.heldBytes
    if (room <= 0) return
    const kept = new Uint8Array(bytes.subarray(0, room))
    this.held.push(kept)
    this.heldBytes += kept.length
  }

  private closeLine(): LineSelection | undefined {
    this.lineNumber += 1
    this.lineIsOpen = false
    if (this.lineNumber < this.range.firstLine) return undefined
    if (this.lines.length >= this.range.limit) return this.stopped(EStop.LineLimit)

    const line = withoutCarriageReturn(this.releaseHeld())
    const kept = line.length > MAX_LINE_CHARS ? line.slice(0, MAX_LINE_CHARS) : line
    this.bytes += encoder.encode(kept).length + 1
    if (this.bytes > MAX_READ_BYTES && this.lines.length > 0) return this.stopped(EStop.ByteLimit)

    if (kept.length < line.length) this.clipped += 1
    this.lines.push(kept)
    return undefined
  }

  private releaseHeld(): string {
    const line = new Uint8Array(this.heldBytes)
    let at = 0
    for (const part of this.held) {
      line.set(part, at)
      at += part.length
    }
    this.held = []
    this.heldBytes = 0
    return (this.lineNumber === 1 ? firstLineDecoder : lineDecoder).decode(line)
  }

  private stopped(stop: EStop): LineSelection {
    return {
      kind: EScan.Selected,
      lines: this.lines,
      stop,
      clipped: this.clipped,
      nextLine: this.lineNumber,
    }
  }
}
