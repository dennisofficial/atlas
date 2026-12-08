export const RAW_ERROR_WINDOW_MS = 5 * 60 * 1000
export const RAW_ERROR_MAX_HOSTNAMES = 500

type HostnameWindow = { sentAt: number; suppressed: number }

export class RawErrorSampler {
  private readonly windows = new Map<string, HostnameWindow>()

  constructor(private readonly now: () => number = Date.now) {}

  admit(hostname: string): { suppressed: number } | undefined {
    const at = this.now()
    const window = this.windows.get(hostname)
    if (window !== undefined && at - window.sentAt < RAW_ERROR_WINDOW_MS) {
      window.suppressed += 1
      return undefined
    }
    this.windows.delete(hostname)
    this.windows.set(hostname, { sentAt: at, suppressed: 0 })
    this.evictOldest()
    return { suppressed: window?.suppressed ?? 0 }
  }

  private evictOldest(): void {
    for (const hostname of this.windows.keys()) {
      if (this.windows.size <= RAW_ERROR_MAX_HOSTNAMES) return
      this.windows.delete(hostname)
    }
  }
}
