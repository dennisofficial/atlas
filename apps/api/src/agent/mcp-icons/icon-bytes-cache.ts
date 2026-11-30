const CACHE_LIMIT = 200

export class IconBytesCache {
  private readonly entries = new Map<string, Uint8Array>()

  get(file: string): Uint8Array | undefined {
    const found = this.entries.get(file)
    if (found === undefined) return undefined
    this.entries.delete(file)
    this.entries.set(file, found)
    return found
  }

  set(args: { file: string; bytes: Uint8Array }): void {
    this.entries.delete(args.file)
    this.entries.set(args.file, args.bytes)
    if (this.entries.size <= CACHE_LIMIT) return
    const oldest = this.entries.keys().next()
    if (!oldest.done) this.entries.delete(oldest.value)
  }
}

const MISS_LIMIT = 500

const MISS_TTL_MS = 5 * 60 * 1000

export class IconMissCache {
  private readonly until = new Map<string, number>()

  constructor(private readonly now: () => number) {}

  has(file: string): boolean {
    const expiry = this.until.get(file)
    if (expiry === undefined) return false
    if (expiry > this.now()) return true
    this.until.delete(file)
    return false
  }

  add(file: string): void {
    this.until.delete(file)
    this.until.set(file, this.now() + MISS_TTL_MS)
    if (this.until.size <= MISS_LIMIT) return
    const oldest = this.until.keys().next()
    if (!oldest.done) this.until.delete(oldest.value)
  }
}
