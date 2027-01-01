export class FrameQueue<Frame> {
  private frames: Frame[] = []
  private ended = false
  private readonly waiters: (() => void)[] = []

  constructor(private readonly capacity: number) {}

  push(frame: Frame): void {
    if (this.ended) return
    this.frames.push(frame)
    if (this.frames.length > this.capacity) this.frames.shift()
    this.wake()
  }

  end(): void {
    if (this.ended) return
    this.ended = true
    this.wake()
  }

  async next(): Promise<Frame | undefined> {
    while (this.frames.length === 0) {
      if (this.ended) return undefined
      await new Promise<void>((resolve) => this.waiters.push(resolve))
    }
    return this.frames.shift()
  }

  private wake(): void {
    for (const waiter of this.waiters.splice(0)) waiter()
  }
}
