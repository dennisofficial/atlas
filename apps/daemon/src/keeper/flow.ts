export class StreamFlow {
  private acked = 0
  private sent = 0

  constructor(private readonly args: { windowBytes: number; lossless: boolean }) {}

  offer(total: number): { send: boolean; hold: boolean } {
    const { lossless } = this.args
    if (lossless) return { send: true, hold: this.isFull(total) }
    const send = !this.isFull(this.sent)
    if (send) this.sent = total
    return { send, hold: false }
  }

  ack(args: { bytes: number; total: number }): { release: boolean } {
    this.acked = Math.max(this.acked, args.bytes)
    return { release: !this.isFull(args.total) }
  }

  private isFull(offset: number): boolean {
    return offset - this.acked >= this.args.windowBytes / 2
  }
}
