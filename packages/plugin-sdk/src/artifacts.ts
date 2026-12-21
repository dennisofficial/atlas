import type { JsonValue } from '@dltech/atlas-core'

export type PodArtifact = { name: string; subdomain: string; url: string }

export type PodArtifactFile = {
  path: string
  tree: 'src' | 'dist'
  sha256: string
  size: number
  type: string
}

export type PodArtifactUpload = { path: string; tree: 'src' | 'dist'; url: string }

export type PodArtifactPublish = {
  artifactId: string
  version: number
  uploads: readonly PodArtifactUpload[]
  previewUploadUrl?: string | undefined
}

export type PodArtifactCommit = {
  artifactId: string
  version: number
  spec?: Record<string, unknown> | undefined
  log?: string | undefined
  durationMs?: number | undefined
}

export type PodArtifactDataEntry = { key: string; size: number; updatedAt: string }

export type PodArtifactData = {
  list(args: {
    name: string
    prefix?: string | undefined
  }): Promise<readonly PodArtifactDataEntry[]>
  get(args: {
    name: string
    key: string
  }): Promise<(PodArtifactDataEntry & { value: JsonValue }) | null>
  set(args: { name: string; key: string; value: JsonValue }): Promise<PodArtifactDataEntry>
  delete(args: { name: string; key: string }): Promise<boolean>
}

export type PodArtifacts = {
  list(): Promise<readonly PodArtifact[]>
  create(args: { name: string }): Promise<PodArtifact>
  beginPublish(args: {
    name: string
    files: readonly PodArtifactFile[]
  }): Promise<PodArtifactPublish>
  commitPublish(args: PodArtifactCommit): Promise<PodArtifact>
  source(args: { name: string }): Promise<readonly { path: string; url: string }[]>
  delete(args: { name: string }): Promise<PodArtifact>
  data: PodArtifactData
}

const noArtifacts = (): never => {
  throw new Error('this session cannot reach artifacts')
}

export const EMPTY_ARTIFACTS: PodArtifacts = Object.freeze({
  list: async () => noArtifacts(),
  create: async () => noArtifacts(),
  beginPublish: async () => noArtifacts(),
  commitPublish: async () => noArtifacts(),
  source: async () => noArtifacts(),
  delete: async () => noArtifacts(),
  data: Object.freeze({
    list: async () => noArtifacts(),
    get: async () => noArtifacts(),
    set: async () => noArtifacts(),
    delete: async () => noArtifacts(),
  }),
})
