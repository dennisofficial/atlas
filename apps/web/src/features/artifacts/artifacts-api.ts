import type { JsonValue } from '@dltech/atlas-core'

import { api, cloudCall } from '@/lib/api-client'

export const ARTIFACTS_KEY = 'artifacts'

export const artifactKeyOf = (ref: string): string => `artifact:${ref}`

export const artifactDataKeyOf = (ref: string): string => `artifact-data:${ref}`

export const artifactDataValueKeyOf = (args: { ref: string; key: string }): string =>
  `${artifactDataKeyOf(args.ref)}:${args.key}`

export const fetchArtifacts = () => cloudCall(api.artifacts.list.query())

export const fetchArtifact = (ref: string) => cloudCall(api.artifacts.get.query({ subdomain: ref }))

export const deleteArtifact = (ref: string) =>
  cloudCall(api.artifacts.unpublish.mutate({ subdomain: ref }))

export const fetchArtifactData = (ref: string) =>
  cloudCall(api.artifacts.dataList.query({ subdomain: ref }))

export const fetchArtifactDataValue = (args: { ref: string; key: string }) =>
  cloudCall(api.artifacts.dataGet.query({ subdomain: args.ref, key: args.key }))

export const saveArtifactDataValue = (args: { ref: string; key: string; value: JsonValue }) =>
  cloudCall(api.artifacts.dataSet.mutate({ subdomain: args.ref, key: args.key, value: args.value }))

export const deleteArtifactDataValue = (args: { ref: string; key: string }) =>
  cloudCall(api.artifacts.dataDelete.mutate({ subdomain: args.ref, key: args.key }))
