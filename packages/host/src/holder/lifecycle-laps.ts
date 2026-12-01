export class LifecycleLaps {
  private readonly ms: Record<string, number> = {}

  constructor(private readonly now: () => number) {}

  async time<T>(args: { name: string; work: () => Promise<T> }): Promise<T> {
    const startedAt = this.now()
    try {
      return await args.work()
    } finally {
      this.ms[args.name] = Math.max(0, this.now() - startedAt)
    }
  }

  values(): Record<string, number> {
    return { ...this.ms }
  }
}
