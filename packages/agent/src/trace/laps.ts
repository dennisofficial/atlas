const TENTH = 10

const tenthOf = (ms: number): number => Math.round(ms * TENTH) / TENTH

export class Laps {
  private readonly spent = new Map<string, number>()

  constructor(private readonly now: () => number = () => performance.now()) {}

  readonly measure = <T>(name: string, run: () => T): T => {
    const startedAt = this.now()
    const result = run()
    this.add({ name, ms: this.now() - startedAt })
    return result
  }

  async time<T>(name: string, run: () => Promise<T>): Promise<T> {
    const startedAt = this.now()
    try {
      return await run()
    } finally {
      this.add({ name, ms: this.now() - startedAt })
    }
  }

  timings(): Record<string, number> {
    return Object.fromEntries([...this.spent].map(([name, ms]) => [name, tenthOf(ms)]))
  }

  private add(args: { name: string; ms: number }): void {
    this.spent.set(args.name, (this.spent.get(args.name) ?? 0) + args.ms)
  }
}
