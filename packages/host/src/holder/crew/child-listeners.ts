import type { SessionRuntime } from '../ports'

type OnReady = SessionRuntime['remoteCalls']['onReady']

export class ChildListeners {
  private current: AbortController | undefined

  constructor(private readonly onReady: OnReady) {}

  open(): AbortController {
    this.stop()
    const listeners = new AbortController()
    this.current = listeners
    return listeners
  }

  stop(): void {
    this.current?.abort()
    this.current = undefined
  }

  release(args: { listeners: AbortController; keep: boolean; onRestart: () => void }): boolean {
    if (args.keep && this.current === args.listeners) {
      this.watchRestart({ listeners: args.listeners, onRestart: args.onRestart })
      return true
    }
    if (this.current === args.listeners) this.current = undefined
    args.listeners.abort()
    return false
  }

  watchRestart(args: { listeners: AbortController; onRestart: () => void }): void {
    const off = this.onReady((hello) => {
      if (hello.restart) args.onRestart()
    })
    args.listeners.signal.addEventListener('abort', off, { once: true })
  }
}
