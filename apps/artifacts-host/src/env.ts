import type { ArtifactBucket } from './route-object'
import type { ArtifactWorkerLoader } from './worker-runtime'

type DurableObjectStubLike = { fetch(request: Request): Promise<Response> }

type DurableObjectIdLike = unknown

export type RealtimeRoomNamespace = {
  idFromName(name: string): DurableObjectIdLike
  get(id: DurableObjectIdLike): DurableObjectStubLike
}

export type ArtifactHostEnv = {
  ARTIFACTS?: ArtifactBucket
  ARTIFACT_DOMAIN?: string
  ATLAS_API_ORIGIN?: string
  ARTIFACTS_HOST_SECRET?: string
  LOADER?: ArtifactWorkerLoader
  ROOMS?: RealtimeRoomNamespace
}
