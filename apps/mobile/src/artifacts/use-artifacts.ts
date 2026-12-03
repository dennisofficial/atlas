import type { ApiClient } from '@dltech/atlas-api-router'
import type { JsonValue } from '@dltech/atlas-core'
import type {
  ArtifactBuild,
  ArtifactDataEntry,
  ArtifactGetOutput,
  ArtifactSummary,
} from '@dltech/atlas-wire/web'
import { useCallback, useMemo } from 'react'

import { EResourceState } from '../settings/api-resource-state'
import { useApiResource } from '../settings/use-api-resource'
import { artifactsApi, type ArtifactsApi, type ArtifactDataValue } from './artifacts-api'

export const useArtifactsClient = ({ api }: { api: ApiClient | undefined }): ArtifactsApi | null =>
  useMemo(() => (api === undefined ? null : artifactsApi({ api })), [api])

export type IArtifactsResource = {
  artifacts: ArtifactSummary[]
  state: EResourceState
  reload: () => void
}

export const useArtifactsResource = ({
  api,
}: {
  api: ApiClient | undefined
}): IArtifactsResource => {
  const client = useArtifactsClient({ api })
  const load = useCallback(async () => (client === null ? [] : client.list()), [client])
  const resource = useApiResource<ArtifactSummary[]>({ load, deps: [client] })
  return { artifacts: resource.data ?? [], state: resource.state, reload: resource.reload }
}

export type IArtifactResource = {
  artifact: ArtifactSummary | null
  build: ArtifactBuild | null
  state: EResourceState
  reload: () => void
  remove: () => Promise<void>
}

export const useArtifactResource = ({
  api,
  subdomain,
}: {
  api: ApiClient | undefined
  subdomain: string
}): IArtifactResource => {
  const client = useArtifactsClient({ api })
  const load = useCallback(
    async (): Promise<ArtifactGetOutput | null> =>
      client === null ? null : client.get({ subdomain }),
    [client, subdomain],
  )
  const resource = useApiResource<ArtifactGetOutput | null>({ load, deps: [client, subdomain] })
  const remove = useCallback(async () => {
    if (client === null) throw new Error('Not signed in')
    await client.remove({ subdomain })
  }, [client, subdomain])
  return {
    artifact: resource.data?.artifact ?? null,
    build: resource.data?.build ?? null,
    state: resource.state,
    reload: resource.reload,
    remove,
  }
}

export type IArtifactDataResource = {
  entries: ArtifactDataEntry[]
  state: EResourceState
  reload: () => void
}

export const useArtifactDataResource = ({
  api,
  subdomain,
}: {
  api: ApiClient | undefined
  subdomain: string
}): IArtifactDataResource => {
  const client = useArtifactsClient({ api })
  const load = useCallback(
    async () => (client === null ? [] : client.dataList({ subdomain })),
    [client, subdomain],
  )
  const resource = useApiResource<ArtifactDataEntry[]>({ load, deps: [client, subdomain] })
  return { entries: resource.data ?? [], state: resource.state, reload: resource.reload }
}

export type ArtifactEntryLoad = { found: ArtifactDataValue | null }

export type IArtifactEntryResource = {
  data: ArtifactEntryLoad | null
  entry: ArtifactDataEntry | null
  value: JsonValue | null
  state: EResourceState
  reload: () => void
}

export const useArtifactEntry = ({
  api,
  subdomain,
  key,
}: {
  api: ApiClient | undefined
  subdomain: string
  key: string
}): IArtifactEntryResource => {
  const client = useArtifactsClient({ api })
  const load = useCallback(
    async (): Promise<ArtifactEntryLoad> => ({
      found: client === null || key === '' ? null : await client.dataGet({ subdomain, key }),
    }),
    [client, subdomain, key],
  )
  const resource = useApiResource<ArtifactEntryLoad>({ load, deps: [client, subdomain, key] })
  const found = resource.data?.found ?? null
  return {
    data: resource.data,
    entry: found?.entry ?? null,
    value: found?.value ?? null,
    state: resource.state,
    reload: resource.reload,
  }
}
