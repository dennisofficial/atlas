import { Injectable } from '@nestjs/common'

@Injectable()
export class DrainStateService {
  private readonly controller = new AbortController()
  private readonly listeners = new Set<() => void>()

  get signal(): AbortSignal {
    return this.controller.signal
  }

  beginDrain(): void {
    if (this.isDraining()) return
    this.controller.abort()
    for (const listener of this.listeners) listener()
  }

  isDraining(): boolean {
    return this.controller.signal.aborted
  }

  onDrain(listener: () => void): void {
    this.listeners.add(listener)
  }
}
