import type { TracePort } from '@dltech/atlas-observability'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { appendLoadedOf, loadedFingerprintOf } from './plugin-resource-loads'
import type { Adoption } from './plugin-resource-refresh'
import { resourcesOf } from './plugin-resource-state'

export class ResourceAdoptions {
  private readonly running = new Map<string, Promise<void>>()
  private readonly ctx: PluginPodContext
  private readonly trace: TracePort | undefined

  constructor(args: { ctx: PluginPodContext; trace: TracePort | undefined }) {
    this.ctx = args.ctx
    this.trace = args.trace
  }

  adopt(adoption: Adoption): Promise<boolean> {
    const key = `${adoption.resource.name}:${adoption.fingerprint}`
    const running = this.running.get(key)
    if (running !== undefined) return running.then(() => true).catch(() => false)
    const fingerprint = loadedFingerprintOf({
      ctx: this.ctx,
      state: resourcesOf(this.ctx),
      resource: adoption.resource.name,
    })
    if (fingerprint === adoption.fingerprint) return Promise.resolve(true)
    const attempt = appendLoadedOf({
      ctx: this.ctx,
      trace: this.trace,
      resource: adoption.resource,
      value: adoption.value,
      fingerprint: adoption.fingerprint,
    }).finally(() => {
      if (this.running.get(key) === attempt) this.running.delete(key)
    })
    this.running.set(key, attempt)
    return attempt.then(() => true).catch(() => false)
  }
}
