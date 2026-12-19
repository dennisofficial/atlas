import type { Event } from '@dltech/atlas-core'

type SpendEvent = Extract<Event, { type: 'assistant-said' } | { type: 'tool-called' }>

export type StepMeterSeed = {
  steps?: number | undefined
  costUsd?: number | undefined
  priced?: boolean | undefined
}

export class StepMeter {
  private total = 0
  private inStep = false
  private usd = 0
  private known = true

  get steps(): number {
    return this.total
  }

  get costUsd(): number {
    return this.usd
  }

  get priced(): boolean {
    return this.known
  }

  reset(seed: StepMeterSeed = {}): void {
    this.total = seed.steps ?? 0
    this.usd = seed.costUsd ?? 0
    this.known = seed.priced ?? true
    this.inStep = false
  }

  observe(event: Event): void {
    if (event.type === 'assistant-said') {
      this.start(event)
      return
    }
    if (event.type === 'tool-called') {
      if (this.inStep || event.ordinal !== 0) return
      this.start(event)
      return
    }
    if (event.type === 'history-compacted') {
      this.inStep = false
      this.countSummary(event)
      return
    }
    this.inStep = false
  }

  private countSummary(event: Extract<Event, { type: 'history-compacted' }>): void {
    if (event.usage === undefined) return
    if (event.usage.costUsd === undefined) {
      this.known = false
      return
    }
    this.usd += event.usage.costUsd
  }

  private start(event: SpendEvent): void {
    this.total += 1
    this.inStep = true
    const costUsd = event.usage?.costUsd
    if (costUsd === undefined) {
      this.known = false
      return
    }
    this.usd += costUsd
  }
}
