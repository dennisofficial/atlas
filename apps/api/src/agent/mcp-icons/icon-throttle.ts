const COOL_DOWN_MS = 10 * 60 * 1000

const LOOKUP_WINDOW_MS = 60 * 60 * 1000

export const MAX_BACKGROUND_REFRESHES = 20

export const MAX_LOOKUPS_PER_WINDOW = 60

const TRACKED_LIMIT = 5_000

export class IconThrottle {
  private readonly cooling = new Map<string, number>()

  private readonly lookups = new Map<string, number[]>()

  constructor(private readonly now: () => number) {}

  isCooling(host: string): boolean {
    const until = this.cooling.get(host)
    if (until === undefined) return false
    if (until > this.now()) return true
    this.cooling.delete(host)
    return false
  }

  cool(host: string): void {
    if (this.cooling.size >= TRACKED_LIMIT) this.dropExpired()
    if (this.cooling.size >= TRACKED_LIMIT) return
    this.cooling.set(host, this.now() + COOL_DOWN_MS)
  }

  allowLookup(owner: string): boolean {
    const now = this.now()
    const recent = (this.lookups.get(owner) ?? []).filter((at) => at > now - LOOKUP_WINDOW_MS)
    if (recent.length >= MAX_LOOKUPS_PER_WINDOW) {
      this.lookups.set(owner, recent)
      return false
    }
    if (!this.lookups.has(owner) && this.lookups.size >= TRACKED_LIMIT) this.dropIdleOwners()
    this.lookups.set(owner, [...recent, now])
    return true
  }

  private dropExpired(): void {
    const now = this.now()
    for (const [host, until] of this.cooling) if (until <= now) this.cooling.delete(host)
  }

  private dropIdleOwners(): void {
    const floor = this.now() - LOOKUP_WINDOW_MS
    for (const [owner, stamps] of this.lookups) {
      if ((stamps[stamps.length - 1] ?? 0) <= floor) this.lookups.delete(owner)
    }
  }
}
