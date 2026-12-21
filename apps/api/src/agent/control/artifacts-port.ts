import type { JsonValue } from '@dltech/atlas-core'
import type {
  PodArtifact,
  PodArtifactCommit,
  PodArtifactDataEntry,
  PodArtifactFile,
  PodArtifactPublish,
} from '@dltech/atlas-plugin-sdk'

export type PodArtifactSource = { path: string; url: string }

export type ArtifactsPort = {
  list(args: { userId: string }): Promise<readonly PodArtifact[]>
  create(args: { userId: string; name: string }): Promise<PodArtifact>
  beginPublish(args: {
    userId: string
    name: string
    files: readonly PodArtifactFile[]
  }): Promise<PodArtifactPublish>
  commitPublish(args: { userId: string; commit: PodArtifactCommit }): Promise<PodArtifact>
  source(args: { userId: string; name: string }): Promise<readonly PodArtifactSource[]>
  delete(args: { userId: string; name: string }): Promise<PodArtifact>
  data: {
    list(args: {
      userId: string
      name: string
      prefix?: string | undefined
    }): Promise<readonly PodArtifactDataEntry[]>
    get(args: {
      userId: string
      name: string
      key: string
    }): Promise<(PodArtifactDataEntry & { value: JsonValue }) | null>
    set(args: {
      userId: string
      name: string
      key: string
      value: JsonValue
    }): Promise<PodArtifactDataEntry>
    delete(args: { userId: string; name: string; key: string }): Promise<boolean>
  }
}
