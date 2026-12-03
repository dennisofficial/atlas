import type { ThreadOwner } from '@dltech/atlas-control/postgres'
import type { PodControlClient } from '@dltech/atlas-host'
import type { ArtifactsPort } from './artifacts-port'

export const localArtifactsOf = (args: {
  artifacts: ArtifactsPort | undefined
  ownerOf: (threadId: string) => Promise<ThreadOwner>
}): PodControlClient['artifacts'] => {
  const port = (): ArtifactsPort => {
    if (args.artifacts === undefined) throw new Error('this session cannot reach artifacts')
    return args.artifacts
  }
  const userIdOf = async (threadId: string): Promise<string> =>
    (await args.ownerOf(threadId)).userId

  return {
    list: async ({ threadId }) => await port().list({ userId: await userIdOf(threadId) }),
    create: async ({ threadId, name }) =>
      await port().create({ userId: await userIdOf(threadId), name }),
    beginPublish: async ({ threadId, name, files }) =>
      await port().beginPublish({ userId: await userIdOf(threadId), name, files }),
    commitPublish: async ({ threadId, commit }) =>
      await port().commitPublish({ userId: await userIdOf(threadId), commit }),
    source: async ({ threadId, name }) =>
      await port().source({ userId: await userIdOf(threadId), name }),
    data: {
      list: async ({ threadId, name, prefix }) =>
        await port().data.list({ userId: await userIdOf(threadId), name, prefix }),
      get: async ({ threadId, name, key }) =>
        await port().data.get({ userId: await userIdOf(threadId), name, key }),
      set: async ({ threadId, name, key, value }) =>
        await port().data.set({ userId: await userIdOf(threadId), name, key, value }),
      delete: async ({ threadId, name, key }) =>
        await port().data.delete({ userId: await userIdOf(threadId), name, key }),
    },
  }
}
