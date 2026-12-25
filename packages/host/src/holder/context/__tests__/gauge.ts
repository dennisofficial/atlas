export class Gauge {
  private active = 0
  peak = 0

  async during<T>(work: () => Promise<T>): Promise<T> {
    this.active += 1
    this.peak = Math.max(this.peak, this.active)
    try {
      return await work()
    } finally {
      this.active -= 1
    }
  }
}
