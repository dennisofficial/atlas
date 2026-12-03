import type { ApiClient } from '@dltech/atlas-api-router'

export type ArtifactRow = Awaited<
  ReturnType<ApiClient['artifacts']['list']['query']>
>['artifacts'][number]

export type ArtifactDataRow = Awaited<
  ReturnType<ApiClient['artifacts']['dataList']['query']>
>['entries'][number]

export type ArtifactDataValue = Awaited<
  ReturnType<ApiClient['artifacts']['dataGet']['query']>
>['entry']

export type ArtifactDataListBody = Parameters<ApiClient['artifacts']['dataList']['query']>[0]
export type ArtifactDataKeyBody = Parameters<ApiClient['artifacts']['dataGet']['query']>[0]
export type ArtifactDataSetBody = Parameters<ApiClient['artifacts']['dataSet']['mutate']>[0]

export type SessionArtifactsApi = {
  artifactList(): Promise<readonly ArtifactRow[]>
  artifactDataList(input: ArtifactDataListBody): Promise<readonly ArtifactDataRow[]>
  artifactDataGet(input: ArtifactDataKeyBody): Promise<ArtifactDataValue>
  artifactDataSet(input: ArtifactDataSetBody): Promise<ArtifactDataRow>
  artifactDataDelete(input: ArtifactDataKeyBody): Promise<boolean>
}

export const sessionArtifactsApiOf = (args: {
  api: ApiClient
  guarded: <T>(run: () => Promise<T>) => Promise<T>
}): SessionArtifactsApi => ({
  artifactList: async () => {
    const reply = await args.guarded(() => args.api.artifacts.list.query())
    return reply.artifacts
  },
  artifactDataList: async (input) => {
    const reply = await args.guarded(() => args.api.artifacts.dataList.query(input))
    return reply.entries
  },
  artifactDataGet: async (input) => {
    const reply = await args.guarded(() => args.api.artifacts.dataGet.query(input))
    return reply.entry
  },
  artifactDataSet: async (input) => {
    const reply = await args.guarded(() => args.api.artifacts.dataSet.mutate(input))
    return reply.entry
  },
  artifactDataDelete: async (input) => {
    const reply = await args.guarded(() => args.api.artifacts.dataDelete.mutate(input))
    return reply.deleted
  },
})
