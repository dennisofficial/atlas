const HIGH_WATER_BYTES = 1024 * 1024

export type PacedSocket = {
  send(text: string): unknown
  getBufferedAmount(): number
}

export class PacedOutbox {
  private waiting: string[] = []

  constructor(private readonly socket: PacedSocket) {}

  send(text: string): void {
    this.waiting.push(text)
    this.flush()
  }

  flush(): void {
    let sent = 0
    for (const text of this.waiting) {
      if (this.socket.getBufferedAmount() >= HIGH_WATER_BYTES) break
      this.socket.send(text)
      sent += 1
    }
    if (sent > 0) this.waiting = this.waiting.slice(sent)
  }

  clear(): void {
    this.waiting = []
  }
}
