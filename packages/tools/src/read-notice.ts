import { EStop, MAX_LINE_CHARS, MAX_READ_BYTES, type LineSelection } from '@dltech/atlas-core'

const resumeAt = (nextLine: number): string =>
  `Choose one: read the next lines with offset ${nextLine}, or use grep to find what you need.`

export function noticeFor(args: { path: string; scan: LineSelection }): string | undefined {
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
