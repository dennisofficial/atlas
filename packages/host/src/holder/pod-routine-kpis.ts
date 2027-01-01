import type { ThreadId } from '@dltech/atlas-core'
import type {
  PodRoutineKpiChangeInput,
  PodRoutineKpiDefineInput,
  PodRoutineKpiRecordInput,
  PodRoutineKpiRemoval,
  PodRoutineKpiRemoveInput,
  PodRoutineKpis,
  PodRoutineKpiTarget,
} from '@dltech/atlas-plugin-sdk'
import type { RoutineKpi } from '@dltech/atlas-protocol'

import type { PodControlClient } from './pod-control'
import type { HostStepPort } from './record/host-step'
import { stepKeyOf } from './step-key'

type Called = { threadId: string; stepKey?: string | undefined }

export type PodRoutineKpisClient = {
  list(args: Called & PodRoutineKpiTarget): Promise<readonly RoutineKpi[]>
  define(args: Called & PodRoutineKpiDefineInput): Promise<RoutineKpi>
  change(args: Called & PodRoutineKpiChangeInput): Promise<RoutineKpi>
  record(args: Called & PodRoutineKpiRecordInput): Promise<RoutineKpi>
  remove(args: Called & PodRoutineKpiRemoveInput): Promise<PodRoutineKpiRemoval>
}

export const podRoutineKpisOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
  step: HostStepPort | undefined
}): PodRoutineKpis => {
  const { threadId, step } = args
  const kpis = (): PodRoutineKpisClient => {
    if (args.client === undefined) throw new Error('this session cannot reach the control plane')
    return args.client.routines.kpis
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
    list: async (input) => await kpis().list({ threadId, ...input }),
    define: async (input) => {
      const client = kpis()
      return await write({
        op: 'routineKpis.define',
        input,
        send: (keyed) => client.define(keyed),
      })
    },
    change: async (input) => {
      const client = kpis()
      return await write({
        op: 'routineKpis.change',
        input,
        send: (keyed) => client.change(keyed),
      })
    },
    record: async (input) => {
      const client = kpis()
      return await write({
        op: 'routineKpis.record',
        input,
        send: (keyed) => client.record(keyed),
      })
    },
    remove: async (input) => {
      const client = kpis()
      return await write({
        op: 'routineKpis.remove',
        input,
        send: (keyed) => client.remove(keyed),
      })
    },
  }
}
