import { ESandboxStatus } from '@dltech/atlas-protocol'
import {
  isAgent37Missing,
  liveAgent37Client,
  type Agent37Client,
} from '@dltech/atlas-pods/sandbox/agent37/agent37-client'
import { agent37StartFailureOf } from '@dltech/atlas-pods/sandbox/agent37/agent37-provider-failure'
import type { Agent37Instance } from '@dltech/atlas-pods/sandbox/agent37/agent37-types'

export type Agent37InstanceObservation = {
  status: ESandboxStatus
  reason?: string | undefined
}

export abstract class Agent37InstanceStatus {
  abstract read(args: { instanceId: string }): Promise<Agent37InstanceObservation | undefined>
}

export const sandboxStatusOf = (raw: string): ESandboxStatus | undefined => {
  for (const status of Object.values(ESandboxStatus)) if (status === raw) return status
  return undefined
}

// https://www.agent37.com/docs/agents-api/instances/object.md — `slept_at` is the epoch second the
// instance went to sleep, which is when an asleep one entered the status Agent37 filed the reason in.
const asleepStatusOf = (raw: string): boolean => raw === 'sleeping' || raw === 'stopped'

export const instanceObservationOf = (
  instance: Agent37Instance,
): Agent37InstanceObservation | undefined => {
  const status = sandboxStatusOf(instance.status)
  if (status === undefined) return undefined
  const sleptAt = instance.slept_at
  const failure = agent37StartFailureOf({
    status: instance.status,
    reason: instance.status_reason,
    enteredStatusAtMs:
      asleepStatusOf(instance.status) && sleptAt !== undefined && sleptAt !== null
        ? sleptAt * 1000
        : undefined,
  })
  const reason = failure === null ? undefined : (failure.message ?? failure.detail)
  return { status, ...(reason === undefined || reason.length === 0 ? {} : { reason }) }
}

export class LiveAgent37InstanceStatus extends Agent37InstanceStatus {
  private client: Agent37Client | null = null

  constructor(private readonly apiKey: string | undefined) {
    super()
  }

  private clientOf(): Agent37Client | null {
    if (this.apiKey === undefined) return null
    this.client ??= liveAgent37Client({ apiKey: this.apiKey })
    return this.client
  }

  async read(args: { instanceId: string }): Promise<Agent37InstanceObservation | undefined> {
    const client = this.clientOf()
    if (client === null) return undefined
    try {
      const instance = await client.get({ id: args.instanceId })
      return instanceObservationOf(instance)
    } catch (failure) {
      if (isAgent37Missing(failure)) return undefined
      throw failure
    }
  }
}
