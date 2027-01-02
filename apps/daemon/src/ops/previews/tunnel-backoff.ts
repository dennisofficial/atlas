const BACKOFF_START_MS = 1_000
const BACKOFF_MAX_MS = 30_000

export class RestartBackoff {
  private nextMs = BACKOFF_START_MS
  private timer: ReturnType<typeof setTimeout> | undefined

  get delayMs(): number {
    return this.nextMs
  }

  reset(): void {
    this.nextMs = BACKOFF_START_MS
    this.cancel()
  }

  schedule(task: () => void): void {
    this.cancel()
    const delay = this.nextMs
    this.nextMs = Math.min(this.nextMs * 2, BACKOFF_MAX_MS)
    this.timer = setTimeout(() => {
      this.timer = undefined
      task()
    }, delay)
  }

  cancel(): void {
    if (this.timer === undefined) return
    clearTimeout(this.timer)
    this.timer = undefined
  }
}
