import type { Db } from '@dltech/atlas-db'
import {
  PROJECT_PHOTO_FILE_PATTERN,
  projectPhotoPathnameOf,
  projectPhotoUrlOf,
  storeProjectPhoto,
  type ImageNormalizer,
  type MediaStore,
} from '@dltech/atlas-media'

export type ProjectPhotoServiceArgs = {
  db: Db
  media: MediaStore | undefined
  normalizer: ImageNormalizer
  publicUrl: string
}

export class ProjectPhotoStorageMissingError extends Error {
  constructor() {
    super('image storage is not configured')
    this.name = 'ProjectPhotoStorageMissingError'
  }
}

export class ProjectPhotoService {
  constructor(private readonly args: ProjectPhotoServiceArgs) {}

  urlOf(photoFile: string | null): string | null {
    if (photoFile === null) return null
    return projectPhotoUrlOf({ publicUrl: this.args.publicUrl, file: photoFile })
  }

  async set(args: { projectId: string; bytes: Uint8Array }): Promise<{ photoUrl: string }> {
    const media = this.args.media
    if (media === undefined) throw new ProjectPhotoStorageMissingError()
    const file = await storeProjectPhoto({
      store: media,
      normalizer: this.args.normalizer,
      bytes: args.bytes,
    })
    await this.args.db.orm.public.Project.where({ id: args.projectId }).update({ photoFile: file })
    return { photoUrl: projectPhotoUrlOf({ publicUrl: this.args.publicUrl, file }) }
  }

  async remove(args: { projectId: string }): Promise<void> {
    await this.args.db.orm.public.Project.where({ id: args.projectId }).update({ photoFile: null })
  }

  async bytesOf(file: string): Promise<Uint8Array | undefined> {
    if (!PROJECT_PHOTO_FILE_PATTERN.test(file) || this.args.media === undefined) return undefined
    return (await this.args.media.read({ pathname: projectPhotoPathnameOf(file) })) ?? undefined
  }
}
