const LIVE_BYTES = 1024 * 1024
const TAIL_BYTES = 128 * 1024

export class ForegroundOutput {
  private sent = 0
  private buffered = 0
  private tail: Uint8Array | undefined

  constructor(private readonly send: (bytes: Uint8Array) => void) {}

  write(bytes: Uint8Array): void {
    const live = Math.min(bytes.length, LIVE_BYTES - this.sent)
    if (live > 0) {
      this.send(bytes.subarray(0, live))
      this.sent += live
    }
    if (live === bytes.length) return

    const tail = (this.tail ??= new Uint8Array(TAIL_BYTES))
    const start = Math.max(live, bytes.length - TAIL_BYTES)
    const offset = (this.buffered + start - live) % TAIL_BYTES
    const split = Math.min(bytes.length, start + TAIL_BYTES - offset)
    tail.set(bytes.subarray(start, split), offset)
    if (split < bytes.length) tail.set(bytes.subarray(split))
    this.buffered += bytes.length - live
  }

  finish(): void {
    if (!this.tail) return
    if (this.buffered <= TAIL_BYTES) {
      this.send(this.tail.subarray(0, this.buffered))
      return
    }
    const omitted = this.buffered - TAIL_BYTES
    this.send(Buffer.from(`\n... [${omitted} bytes omitted] ...\n`))
    const offset = this.buffered % TAIL_BYTES
    this.send(this.tail.subarray(offset))
    if (offset > 0) this.send(this.tail.subarray(0, offset))
  }
}
