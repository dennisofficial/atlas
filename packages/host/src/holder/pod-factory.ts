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

  return {
    read: async () => await factory().read({ threadId }),
    turnOn: async (input) => await factory().turnOn({ threadId, ...input }),
    turnOff: async () => await factory().turnOff({ threadId }),
    change: async (input) => await factory().change({ threadId, ...input }),
    addJob: async (input) => {
      const client = factory()
      const key = await stepKeyOf({ step, op: 'factory.addJob', input })
      return await client.addJob({ threadId, ...key, ...input })
    },
  }
}
