import type { ArtifactBucket } from './route-object'
import type { ArtifactWorkerLoader } from './worker-runtime'

export type ArtifactHostEnv = {
  ARTIFACTS?: ArtifactBucket
  ARTIFACT_DOMAIN?: string
  LOADER?: ArtifactWorkerLoader
}
