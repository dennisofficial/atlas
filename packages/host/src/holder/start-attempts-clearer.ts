import type { ControlPlane } from '@dltech/atlas-control'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

export class StartAttemptsClearer {
  private cleared = false

  constructor(
    private readonly deps: {
      plane: Pick<ControlPlane, 'clearStartAttempts'>
      sessionId: string
      log?: LogPort | undefined
    },
  ) {}

  forget(args: { epoch: number | undefined }): void {
    if (this.cleared || args.epoch === undefined) return
    this.cleared = true
    void this.deps.plane
      .clearStartAttempts({ sessionId: this.deps.sessionId, epoch: args.epoch })
      .catch((error: unknown) => {
        this.cleared = false
        this.logFault(error)
      })
  }

  private logFault(error: unknown): void {
    this.deps.log?.error({
      source: 'holder.takeover',
      message: `clearing the start attempts of ${this.deps.sessionId} failed`,
      ...logFieldsOf({ error }),
    })
  }
}
