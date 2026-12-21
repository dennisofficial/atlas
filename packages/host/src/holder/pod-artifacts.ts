import type { ThreadId } from '@dltech/atlas-core'
import type { PodArtifacts } from '@dltech/atlas-plugin-sdk'
import type { PodControlClient } from './pod-control'
import type { HostStepPort } from './record/host-step'
import { stepKeyOf } from './step-key'

const unreachable = (): Error => new Error('this session cannot reach the control plane')

export const podArtifactsOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
  step: HostStepPort | undefined
}): PodArtifacts => {
  const artifacts = (): PodControlClient['artifacts'] => {
    if (args.client === undefined) throw unreachable()
    return args.client.artifacts
  }
  const keyOf = async (op: string, input: object): Promise<{ stepKey?: string | undefined }> =>
    stepKeyOf({ step: args.step, op, input })

  return {
    list: async () => await artifacts().list({ threadId: args.threadId }),
    create: async ({ name }) =>
      await artifacts().create({
        threadId: args.threadId,
        ...(await keyOf('artifacts.create', { name })),
        name,
      }),
    beginPublish: async ({ name, files }) =>
      await artifacts().beginPublish({
        threadId: args.threadId,
        ...(await keyOf('artifacts.beginPublish', { name })),
        name,
        files,
      }),
    commitPublish: async (commit) =>
      await artifacts().commitPublish({
        threadId: args.threadId,
        commit,
        ...(await keyOf('artifacts.commitPublish', commit)),
      }),
    source: async ({ name }) => await artifacts().source({ threadId: args.threadId, name }),
    delete: async ({ name }) =>
      await artifacts().delete({
        threadId: args.threadId,
        ...(await keyOf('artifacts.delete', { name })),
        name,
      }),
    data: {
      list: async ({ name, prefix }) =>
        await artifacts().data.list({ threadId: args.threadId, name, prefix }),
      get: async ({ name, key }) =>
        await artifacts().data.get({ threadId: args.threadId, name, key }),
      set: async (input) =>
        await artifacts().data.set({
          threadId: args.threadId,
          ...(await keyOf('artifacts.data.set', input)),
          ...input,
        }),
      delete: async ({ name, key }) =>
        await artifacts().data.delete({
          threadId: args.threadId,
          ...(await keyOf('artifacts.data.delete', { name, key })),
          name,
          key,
        }),
    },
  }
}
