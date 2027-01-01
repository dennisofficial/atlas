import type { ThreadId } from '@dltech/atlas-core'
import type {
  PodBacklog,
  PodBacklogAddInput,
  PodBacklogAskInput,
  PodBacklogClaimInput,
  PodBacklogList,
  PodBacklogListInput,
  PodBacklogReleaseInput,
  PodBacklogUpdateInput,
} from '@dltech/atlas-plugin-sdk'
import type { BacklogItemView, BacklogOutcome, BacklogReadOutput } from '@dltech/atlas-protocol'

import type { PodControlClient } from './pod-control'
import type { HostStepPort } from './record/host-step'
import { stepKeyOf } from './step-key'

type Called = { threadId: string; stepKey?: string | undefined }

export type PodBacklogClient = {
  list(args: Called & PodBacklogListInput): Promise<PodBacklogList>
  read(args: Called & { number: number }): Promise<BacklogReadOutput>
  add(args: Called & PodBacklogAddInput): Promise<BacklogItemView>
  update(args: Called & PodBacklogUpdateInput): Promise<BacklogOutcome>
  claim(args: Called & PodBacklogClaimInput): Promise<BacklogOutcome>
  release(args: Called & PodBacklogReleaseInput): Promise<BacklogOutcome>
  ask(args: Called & PodBacklogAskInput): Promise<BacklogOutcome>
}

export const podBacklogOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
  step: HostStepPort | undefined
}): PodBacklog => {
  const { threadId, step } = args
  const backlog = (): PodBacklogClient => {
    if (args.client === undefined) throw new Error('this session cannot reach the control plane')
    return args.client.backlog
  }

  const write = async <T extends object, R>(call: {
    op: string
    input: T
    send: (keyed: Called & T) => Promise<R>
  }): Promise<R> => {
    const key = await stepKeyOf({ step, op: call.op, input: call.input })
    return await call.send({ threadId, ...key, ...call.input })
  }

  return {
    list: async (input) => await backlog().list({ threadId, ...input }),
    read: async ({ number }) => await backlog().read({ threadId, number }),
    add: async (input) => {
      const client = backlog()
      return await write({ op: 'backlog.add', input, send: (keyed) => client.add(keyed) })
    },
    update: async (input) => {
      const client = backlog()
      return await write({ op: 'backlog.update', input, send: (keyed) => client.update(keyed) })
    },
    claim: async (input) => {
      const client = backlog()
      return await write({ op: 'backlog.claim', input, send: (keyed) => client.claim(keyed) })
    },
    release: async (input) => {
      const client = backlog()
      return await write({ op: 'backlog.release', input, send: (keyed) => client.release(keyed) })
    },
    ask: async (input) => {
      const client = backlog()
      return await write({ op: 'backlog.ask', input, send: (keyed) => client.ask(keyed) })
    },
  }
}
