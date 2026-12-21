import { previewPathOf } from '@dltech/atlas-artifacts'
import { Injectable, Logger } from '@nestjs/common'
import type {
  PodArtifact,
  PodArtifactCommit,
  PodArtifactFile,
  PodArtifactPublish,
} from '@dltech/atlas-plugin-sdk'
import type { ArtifactsPort, PodArtifactSource } from '../../../agent'
import { ArtifactBlobStore } from './artifact-blob-store'
import { ArtifactDataService } from './artifact-data.service'
import { ArtifactLifecycleService } from './artifact-lifecycle.service'
import { ArtifactLibraryService } from './artifact-library.service'
import { namedArtifact, ownedById } from './artifact-record'
import type { ArtifactRow } from './artifact-rows'
import { ArtifactsService } from './artifacts.service'

@Injectable()
export class ArtifactsPodService implements ArtifactsPort {
  readonly data: ArtifactsPort['data']

  constructor(
    private readonly artifacts: ArtifactsService,
    private readonly library: ArtifactLibraryService,
    private readonly lifecycle: ArtifactLifecycleService,
    private readonly store: ArtifactDataService,
    private readonly blobs: ArtifactBlobStore,
  ) {
    this.data = {
      list: async (args) => {
        const artifact = await this.required(args)
        const listed = await this.store.list({
          userId: args.userId,
          subdomain: artifact.subdomain,
          prefix: args.prefix,
        })
        return listed.entries
      },
      get: async (args) => {
        const artifact = await this.required(args)
        const found = await this.store.get({
          userId: args.userId,
          subdomain: artifact.subdomain,
          key: args.key,
        })
        return found.entry
      },
      set: async (args) => {
        const artifact = await this.required(args)
        const written = await this.store.set({
          userId: args.userId,
          subdomain: artifact.subdomain,
          key: args.key,
          value: args.value,
        })
        return written.entry
      },
      delete: async (args) => {
        const artifact = await this.required(args)
        const removed = await this.store.delete({
          userId: args.userId,
          subdomain: artifact.subdomain,
          key: args.key,
        })
        return removed.deleted
      },
    }
  }

  async list(args: { userId: string }): Promise<readonly PodArtifact[]> {
    const listed = await this.library.list({ userId: args.userId })
    return listed.artifacts.map((artifact) => ({
      name: artifact.name,
      subdomain: artifact.subdomain,
      url: artifact.url,
    }))
  }

  async create(args: { userId: string; name: string }): Promise<PodArtifact> {
    const created = await this.library.create(args)
    return {
      name: created.artifact.name,
      subdomain: created.artifact.subdomain,
      url: created.artifact.url,
    }
  }

  async beginPublish(args: {
    userId: string
    name: string
    files: readonly PodArtifactFile[]
  }): Promise<PodArtifactPublish> {
    const artifact = await this.required(args)
    const begun = await this.artifacts.beginPublish({
      userId: args.userId,
      body: { subdomain: artifact.subdomain, entries: [...args.files] },
    })
    const preview = await this.blobs
      .presignUpload({
        pathname: previewPathOf({ id: begun.subdomain, version: begun.version }),
        maxBytes: 1024 * 1024,
      })
      .catch(() => {
        Logger.warn(
          `Could not sign the preview upload for ${begun.subdomain}`,
          ArtifactsPodService.name,
        )
      })
    return {
      ...(preview ? { previewUploadUrl: preview.url } : {}),
      artifactId: begun.artifactId,
      version: begun.version,
      uploads: begun.uploads.map((upload) => ({
        path: upload.path,
        tree: upload.tree,
        url: upload.url,
      })),
    }
  }

  async commitPublish(args: { userId: string; commit: PodArtifactCommit }): Promise<PodArtifact> {
    const committed = await this.artifacts.commitPublish({
      userId: args.userId,
      body: {
        artifactId: args.commit.artifactId,
        version: args.commit.version,
        ...(args.commit.spec === undefined ? {} : { spec: args.commit.spec }),
        ...(args.commit.log === undefined ? {} : { log: args.commit.log }),
        ...(args.commit.durationMs === undefined ? {} : { durationMs: args.commit.durationMs }),
      },
    })
    const artifact = await ownedById({ userId: args.userId, artifactId: args.commit.artifactId })
    return { name: artifact.name, subdomain: committed.subdomain, url: committed.url }
  }

  async source(args: { userId: string; name: string }): Promise<readonly PodArtifactSource[]> {
    const artifact = await this.required(args)
    const exported = await this.library.sourceExport({
      userId: args.userId,
      subdomain: artifact.subdomain,
    })
    return exported.entries
  }

  async delete(args: { userId: string; name: string }): Promise<PodArtifact> {
    const artifact = await this.required(args)
    const found = await this.library.get({ userId: args.userId, subdomain: artifact.subdomain })
    await this.lifecycle.unpublish({ userId: args.userId, subdomain: artifact.subdomain })
    return { name: artifact.name, subdomain: artifact.subdomain, url: found.artifact.url }
  }

  private async required(args: { userId: string; name: string }): Promise<ArtifactRow> {
    const artifact = await namedArtifact(args)
    if (artifact === null) {
      throw new Error(`no artifact named ${args.name}; create it with artifact_create`)
    }
    return artifact
  }
}
