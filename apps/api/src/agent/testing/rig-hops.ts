import type { HostBus } from '@dltech/atlas-host'
import type { ModelPort } from '@dltech/atlas-core'

export type Hop = { kind: 'wake' | 'model-request' | 'first-delta'; sessionId: string; at: number }

export class HopLog {
  private hops: Hop[] = []

  constructor(private readonly enabled: boolean) {}

  mark(hop: Hop): void {
    this.hops.push(hop)
  }

  drain(): Hop[] {
    const drained = this.hops
    this.hops = []
    return drained
  }

  busOf(bus: HostBus): HostBus {
    if (!this.enabled) return bus
    return {
      ...bus,
      onWake: (listener) =>
        bus.onWake((sessionId) => {
          this.mark({ kind: 'wake', sessionId, at: Date.now() })
          listener(sessionId)
        }),
      live: (args) => {
        const published = bus.live(args)
        if (args.frame.type !== 'delta') return published
        return published.then(() => {
          this.mark({ kind: 'first-delta', sessionId: args.key, at: Date.now() })
        })
      },
    }
  }

  modelOf(args: { model: ModelPort; sessionId: string }): ModelPort {
    if (!this.enabled) return args.model
    return {
      identity: args.model.identity,
      traits: () => args.model.traits?.() ?? {},
      step: (stepArgs) => {
        this.mark({ kind: 'model-request', sessionId: args.sessionId, at: Date.now() })
        return args.model.step(stepArgs)
      },
    }
  }
}
