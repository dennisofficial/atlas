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
