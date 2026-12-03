import type { JsonValue } from '@dltech/atlas-core'

import type {
  ArtifactDataKeyBody,
  ArtifactDataListBody,
  ArtifactDataRow,
  ArtifactDataSetBody,
  ArtifactDataValue,
  ArtifactRow,
} from '../session-artifacts-api'

export type FakeArtifacts = {
  list: () => readonly ArtifactRow[]
  dataList: (input: ArtifactDataListBody) => readonly ArtifactDataRow[]
  dataGet: (input: ArtifactDataKeyBody) => ArtifactDataValue
  dataSet: (input: ArtifactDataSetBody) => ArtifactDataRow
  dataDelete: (input: ArtifactDataKeyBody) => boolean
  setRows: (rows: readonly ArtifactRow[]) => void
  setData: (data: Readonly<Record<string, Readonly<Record<string, JsonValue>>>>) => void
}

const entryOf = ({ key, value }: { key: string; value: JsonValue }): ArtifactDataRow => ({
  key,
  size: new TextEncoder().encode(JSON.stringify(value)).byteLength,
  updatedAt: '2026-12-03T00:00:00.000Z',
})

export const fakeArtifacts = (): FakeArtifacts => {
  let rows: readonly ArtifactRow[] = []
  let data: Readonly<Record<string, Readonly<Record<string, JsonValue>>>> = {}
  return {
    list: () => rows,
    dataList: (input) =>
      Object.entries(data[input.subdomain] ?? {}).map(([key, value]) => entryOf({ key, value })),
    dataGet: (input) => {
      const held = data[input.subdomain]?.[input.key]
      if (held === undefined) return null
      return { ...entryOf({ key: input.key, value: held }), value: held }
    },
    dataSet: (input) => {
      data = {
        ...data,
        [input.subdomain]: { ...(data[input.subdomain] ?? {}), [input.key]: input.value },
      }
      return entryOf({ key: input.key, value: input.value })
    },
    dataDelete: (input) => {
      const { [input.key]: _removed, ...rest } = data[input.subdomain] ?? {}
      data = { ...data, [input.subdomain]: rest }
      return true
    },
    setRows: (next) => {
      rows = next
    },
    setData: (next) => {
      data = next
    },
  }
}
