const MAX_READ_BYTES = 262_144

export const MAX_LINE_CHARS = 2_000

const CARRIAGE_RETURN_CHARS = 1

const KEPT_OF_OPEN_LINE = MAX_LINE_CHARS + CARRIAGE_RETURN_CHARS + 1

export const READ_WINDOW_BYTES = 8 * 1024 * 1024

export const MAX_SCAN_BYTES = 256 * 1024 * 1024

export enum EScan {
  Selected = 'selected',
  PastEnd = 'past-end',
  TooFar = 'too-far',
}

export enum EStop {
  EndOfFile = 'end-of-file',
  LineLimit = 'line-limit',
  ByteLimit = 'byte-limit',
}

export type Selection = {
  kind: EScan.Selected
  lines: string[]
  stop: EStop
  clipped: number
  nextLine: number
}

export type LineScan =
  | Selection
  | { kind: EScan.PastEnd; totalLines: number }
  | { kind: EScan.TooFar; scannedLines: number }

export type ReadWindow = (args: { offset: number; length: number }) => Promise<Uint8Array>

const withoutCarriageReturn = (line: string): string =>
  line.endsWith('\r') ? line.slice(0, -1) : line

class LineCollector {
  private readonly lines: string[] = []
  private bytes = 0
  private clipped = 0
  lineNumber = 0

  constructor(private readonly args: { firstLine: number; limit: number }) {}

  take(raw: string): Selection | undefined {
    this.lineNumber += 1
    if (this.lineNumber < this.args.firstLine) return undefined
    if (this.lines.length >= this.args.limit) return this.stopped(EStop.LineLimit)

    const line = withoutCarriageReturn(raw)
    const kept = line.length > MAX_LINE_CHARS ? line.slice(0, MAX_LINE_CHARS) : line
    this.bytes += Buffer.byteLength(kept, 'utf8') + 1
    if (this.bytes > MAX_READ_BYTES && this.lines.length > 0) return this.stopped(EStop.ByteLimit)

    if (kept.length < line.length) this.clipped += 1
    this.lines.push(kept)
    return undefined
  }

  atEndOfFile(): LineScan {
    if (this.lines.length === 0) return { kind: EScan.PastEnd, totalLines: this.lineNumber }
    return { ...this.stopped(EStop.EndOfFile), nextLine: this.lineNumber + 1 }
  }

  private stopped(stop: EStop): Selection {
    return {
      kind: EScan.Selected,
      lines: this.lines,
      stop,
      clipped: this.clipped,
      nextLine: this.lineNumber,
    }
  }
}

export async function scanLines(args: {
  firstWindow: Uint8Array
  readWindow: ReadWindow
  firstLine: number
  limit: number
}): Promise<LineScan> {
  const collector = new LineCollector(args)
  const decoder = new TextDecoder()
  let window = args.firstWindow
  let offset = 0
  let open = ''

  for (;;) {
    const pieces = (open + decoder.decode(window, { stream: true })).split('\n')
    open = (pieces.pop() ?? '').slice(0, KEPT_OF_OPEN_LINE)
    for (const piece of pieces) {
      const stopped = collector.take(piece)
      if (stopped !== undefined) return stopped
    }
    offset += window.length
    if (window.length < READ_WINDOW_BYTES) break
    if (offset >= MAX_SCAN_BYTES) {
      return { kind: EScan.TooFar, scannedLines: collector.lineNumber }
    }
    window = await args.readWindow({ offset, length: READ_WINDOW_BYTES })
  }

  open += decoder.decode()
  return (open === '' ? undefined : collector.take(open)) ?? collector.atEndOfFile()
}

const resumeAt = (nextLine: number): string =>
  `Choose one: read the next lines with offset ${nextLine}, or use grep to find what you need.`

export function noticeFor(args: { path: string; scan: Selection }): string | undefined {
  const { path, scan } = args
  const notes: string[] = []

  if (scan.stop === EStop.LineLimit) {
    notes.push(`Stopped after ${scan.lines.length} lines. ${resumeAt(scan.nextLine)}`)
  }
  if (scan.stop === EStop.ByteLimit) {
    notes.push(
      `Stopped at the ${MAX_READ_BYTES} byte limit after ${scan.lines.length} lines. ${resumeAt(scan.nextLine)}`,
    )
  }
  if (scan.clipped === 1) {
    notes.push(
      `1 line ran past ${MAX_LINE_CHARS} characters and was clipped. ${path} is not shown in full.`,
    )
  }
  if (scan.clipped > 1) {
    notes.push(
      `${scan.clipped} lines ran past ${MAX_LINE_CHARS} characters and were clipped. ${path} is not shown in full.`,
    )
  }

  return notes.length === 0 ? undefined : notes.join(' ')
}

export const tooFarReason = (args: {
  path: string
  firstLine: number
  scannedLines: number
}): string =>
  `Line ${args.firstLine} of ${args.path} is too deep to read: the first ${MAX_SCAN_BYTES / 1024 / 1024} MB end at line ${args.scannedLines}. Use bash with sed -n '<first>,<last>p' on it, or grep to find what you need.`
