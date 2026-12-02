enum EPreparationState {
  Idle = 'idle',
  Preparing = 'preparing',
  Ready = 'ready',
  Failed = 'failed',
}

export class IdleReleasePreparation {
  private generation = 0
  private state = EPreparationState.Idle
  private attempt: Promise<void> | undefined
  private stopped = false

  constructor(
    private readonly args: {
      work(): Promise<void>
      faulted(error: unknown): void
      request(): void
    },
  ) {}

  prepare(): boolean {
    if (this.stopped) return false
    if (this.state === EPreparationState.Idle) this.start()
    return this.state === EPreparationState.Ready || this.state === EPreparationState.Failed
  }

  invalidate(): void {
    this.generation += 1
    this.state = EPreparationState.Idle
    this.attempt = undefined
  }

  stop(): void {
    this.stopped = true
    this.invalidate()
  }

  settle(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (this.state === EPreparationState.Idle) this.start()
    return this.attempt ?? Promise.resolve()
  }

  private start(): void {
    const generation = this.generation
    this.state = EPreparationState.Preparing
    this.attempt = this.run(generation)
  }

  private async run(generation: number): Promise<void> {
    try {
      await this.args.work()
    } catch (error: unknown) {
      this.finish({ generation, state: EPreparationState.Failed, error })
      return
    }
    this.finish({ generation, state: EPreparationState.Ready })
  }

  private finish(
    args:
      | { generation: number; state: EPreparationState.Ready }
      | { generation: number; state: EPreparationState.Failed; error: unknown },
  ): void {
    if (this.stopped || args.generation !== this.generation) return
    this.state = args.state
    if (args.state === EPreparationState.Failed) this.args.faulted(args.error)
    this.args.request()
  }
}
