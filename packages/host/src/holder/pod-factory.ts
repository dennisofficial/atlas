import type { ThreadId } from '@dltech/atlas-core'
import type {
  PodFactory,
  PodFactoryAddJobInput,
  PodFactoryChangeInput,
  PodFactoryTurnOnInput,
} from '@dltech/atlas-plugin-sdk'
import type { FactoryView, Routine } from '@dltech/atlas-protocol'

import type { PodControlClient } from './pod-control'
import type { HostStepPort } from './record/host-step'
import { stepKeyOf } from './step-key'

type Called = { threadId: string; stepKey?: string | undefined }

export type PodFactoryClient = {
  read(args: Called): Promise<FactoryView>
  turnOn(args: Called & PodFactoryTurnOnInput): Promise<FactoryView>
  turnOff(args: Called): Promise<FactoryView>
  change(args: Called & PodFactoryChangeInput): Promise<FactoryView>
  addJob(args: Called & PodFactoryAddJobInput): Promise<Routine>
}

export const podFactoryOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
  step: HostStepPort | undefined
}): PodFactory => {
  const { threadId, step } = args
  const factory = (): PodFactoryClient => {
    if (args.client === undefined) throw new Error('this session cannot reach the control plane')
    return args.client.routines.factory
  }

  const keyed = async (op: string, input: object) => ({
    client: factory(),
    key: await stepKeyOf({ step, op, input }),
  })

  return {
    read: async () => await factory().read({ threadId }),
    turnOn: async (input) => {
      const { client, key } = await keyed('factory.turnOn', input)
      return await client.turnOn({ threadId, ...key, ...input })
    },
    turnOff: async () => {
      const { client, key } = await keyed('factory.turnOff', {})
      return await client.turnOff({ threadId, ...key })
    },
    change: async (input) => {
      const { client, key } = await keyed('factory.change', input)
      return await client.change({ threadId, ...key, ...input })
    },
    addJob: async (input) => {
      const { client, key } = await keyed('factory.addJob', input)
      return await client.addJob({ threadId, ...key, ...input })
    },
  }
}
