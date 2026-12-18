import type { TracePort } from '@dltech/atlas-observability'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { appendAllLoadedOf, loadedFingerprintOf } from './plugin-resource-loads'
import type { Adoption } from './plugin-resource-refresh'
import { resourcesOf } from './plugin-resource-state'

const keyOf = (adoption: Adoption): string => `${adoption.resource.name}:${adoption.fingerprint}`

const adoptedBy = (attempt: Promise<void>): Promise<boolean> =>
  attempt.then(
    () => true,
    () => false,
  )

export class ResourceAdoptions {
  private readonly running = new Map<string, Promise<void>>()
  private readonly ctx: PluginPodContext
  private readonly trace: TracePort | undefined

  constructor(args: { ctx: PluginPodContext; trace: TracePort | undefined }) {
    this.ctx = args.ctx
    this.trace = args.trace
  }

  async adopt(adoptions: readonly Adoption[]): Promise<ReadonlySet<string>> {
    const outcomes: Promise<{ name: string; adopted: boolean }>[] = []
    const fresh: Adoption[] = []
    for (const adoption of adoptions) {
      const name = adoption.resource.name
      const running = this.running.get(keyOf(adoption))
      if (running !== undefined) {
        outcomes.push(adoptedBy(running).then((adopted) => ({ name, adopted })))
        continue
      }
      if (this.loadedAlready(adoption)) {
        outcomes.push(Promise.resolve({ name, adopted: true }))
        continue
      }
      fresh.push(adoption)
    }
    if (fresh.length > 0) {
      const attempt = this.appendAll(fresh)
      for (const adoption of fresh) {
        outcomes.push(
          adoptedBy(attempt).then((adopted) => ({ name: adoption.resource.name, adopted })),
        )
      }
    }
    const settled = await Promise.all(outcomes)
    return new Set(settled.flatMap((outcome) => (outcome.adopted ? [outcome.name] : [])))
  }

  private loadedAlready(adoption: Adoption): boolean {
    const fingerprint = loadedFingerprintOf({
      ctx: this.ctx,
      state: resourcesOf(this.ctx),
      resource: adoption.resource.name,
    })
    return fingerprint === adoption.fingerprint
  }

  private appendAll(adoptions: readonly Adoption[]): Promise<void> {
    const attempt = appendAllLoadedOf({ ctx: this.ctx, trace: this.trace, loaded: adoptions })
    const keys = adoptions.map(keyOf)
    const tracked = attempt.finally(() => {
      for (const key of keys) {
        if (this.running.get(key) === tracked) this.running.delete(key)
      }
    })
    for (const key of keys) this.running.set(key, tracked)
    return tracked
  }
}
