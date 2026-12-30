import { Inject, Injectable } from '@nestjs/common'
import { ControlPlane } from '@dltech/atlas-control'
import type { ESandboxStatus } from '@dltech/atlas-protocol'
import { applySandboxStatus } from '../../../agent'

@Injectable()
export class Agent37WebhookService {
  constructor(@Inject(ControlPlane) private readonly plane: ControlPlane) {}

  async applyStatus(args: {
    instanceId: string
    status: ESandboxStatus
    reason?: string | undefined
    at: string
  }): Promise<boolean> {
    return applySandboxStatus({
      plane: this.plane,
      sandboxInstanceId: args.instanceId,
      status: args.status,
      reason: args.reason,
      at: args.at,
    })
  }
}
