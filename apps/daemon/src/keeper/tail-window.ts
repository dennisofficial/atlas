export class TailWindow {
  private sent = 0
  private buffered = 0
  private tail: Uint8Array | undefined

  constructor(
    private readonly args: {
      liveBytes: number
      tailBytes: number
      send: (bytes: Uint8Array) => void
    },
  ) {}

  write(bytes: Uint8Array): void {
    const { liveBytes, tailBytes, send } = this.args
    const live = Math.max(0, Math.min(bytes.length, liveBytes - this.sent))
    if (live > 0) {
      send(bytes.subarray(0, live))
      this.sent += live
    }
    if (live === bytes.length || tailBytes === 0) return

    const tail = (this.tail ??= new Uint8Array(tailBytes))
    const start = Math.max(live, bytes.length - tailBytes)
    const offset = (this.buffered + start - live) % tailBytes
    const split = Math.min(bytes.length, start + tailBytes - offset)
    tail.set(bytes.subarray(start, split), offset)
    if (split < bytes.length) tail.set(bytes.subarray(split))
    this.buffered += bytes.length - live
  }

  finish(): void {
    const { tailBytes, send } = this.args
    const tail = this.tail
    if (!tail) return
    this.tail = undefined
    if (this.buffered <= tailBytes) {
      send(tail.subarray(0, this.buffered))
      return
    }
    const omitted = this.buffered - tailBytes
    send(Buffer.from(`\n... [${omitted} bytes omitted] ...\n`))
    const offset = this.buffered % tailBytes
    send(tail.subarray(offset))
    if (offset > 0) send(tail.subarray(0, offset))
  }
}
