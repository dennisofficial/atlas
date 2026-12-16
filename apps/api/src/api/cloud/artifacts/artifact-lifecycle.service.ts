import { Injectable } from '@nestjs/common'
import {
  dataPrefixOf,
  previewPrefixOf,
  routePathOf,
  routePrefixOf,
  sourcePrefixOf,
} from '@dltech/atlas-artifacts'
import type { ArtifactUnpublishOutput } from '@dltech/atlas-wire'
import { ArtifactBlobStore } from './artifact-blob-store'
import { withArtifactLock } from './artifact-lock'
import { ownedArtifact } from './artifact-repository'
import { removeTree } from './artifact-tree'

@Injectable()
export class ArtifactLifecycleService {
  constructor(private readonly blobs: ArtifactBlobStore) {}

  async unpublish(args: { userId: string; subdomain: string }): Promise<ArtifactUnpublishOutput> {
    const artifact = await ownedArtifact(args)
    await withArtifactLock({
      artifactId: artifact.id,
      work: async (tx) => {
        await this.blobs.delete({ pathname: routePathOf({ id: artifact.subdomain }) })
        await tx.orm.public.Artifact.where({ id: artifact.id }).deleteAndCount()
      },
    })
    await removeTree({ blobs: this.blobs, prefix: routePrefixOf({ id: artifact.subdomain }) })
    await removeTree({ blobs: this.blobs, prefix: sourcePrefixOf({ id: artifact.subdomain }) })
    await removeTree({ blobs: this.blobs, prefix: dataPrefixOf({ id: artifact.subdomain }) })
    await removeTree({ blobs: this.blobs, prefix: previewPrefixOf({ id: artifact.subdomain }) })
    return { ok: true }
  }
}
