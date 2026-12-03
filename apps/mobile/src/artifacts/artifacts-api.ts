import type { ApiClient } from '@dltech/atlas-api-router'
import type { JsonValue } from '@dltech/atlas-core'
import type { ArtifactDataEntry, ArtifactGetOutput, ArtifactSummary } from '@dltech/atlas-wire/web'

export type ArtifactDataValue = {
  entry: ArtifactDataEntry
  value: JsonValue
}

export type ArtifactsApi = {
  list: () => Promise<ArtifactSummary[]>
  get: (args: { subdomain: string }) => Promise<ArtifactGetOutput>
  remove: (args: { subdomain: string }) => Promise<void>
  dataList: (args: { subdomain: string }) => Promise<ArtifactDataEntry[]>
  dataGet: (args: { subdomain: string; key: string }) => Promise<ArtifactDataValue | null>
  dataSet: (args: {
    subdomain: string
    key: string
    value: JsonValue
  }) => Promise<ArtifactDataEntry>
  dataDelete: (args: { subdomain: string; key: string }) => Promise<void>
}

export const artifactsApi = ({ api }: { api: ApiClient }): ArtifactsApi => ({
  list: async () => (await api.artifacts.list.query()).artifacts,
  get: (args) => api.artifacts.get.query(args),
  remove: async (args) => {
    await api.artifacts.unpublish.mutate(args)
  },
  dataList: async (args) => (await api.artifacts.dataList.query(args)).entries,
  dataGet: async (args) => {
    const { entry } = await api.artifacts.dataGet.query(args)
    if (entry === null) return null
    const { value, ...meta } = entry
    return { entry: meta, value }
  },
  dataSet: async (args) => (await api.artifacts.dataSet.mutate(args)).entry,
  dataDelete: async (args) => {
    await api.artifacts.dataDelete.mutate(args)
  },
})
