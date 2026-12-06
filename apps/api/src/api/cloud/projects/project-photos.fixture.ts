import type { Provider } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import { FakeImageNormalizer, FakeMediaStore } from '@dltech/atlas-media/testing'
import { PROJECT_PHOTOS, ProjectPhotoService } from '../../../agent'

export const PHOTO_PUBLIC_URL = 'https://api.test'

export const fakeProjectPhotos = (
  store: FakeMediaStore = new FakeMediaStore(),
  normalizer: FakeImageNormalizer = new FakeImageNormalizer(),
): ProjectPhotoService =>
  new ProjectPhotoService({ db, media: store, normalizer, publicUrl: PHOTO_PUBLIC_URL })

export const projectPhotosProvider = (
  photos: ProjectPhotoService = fakeProjectPhotos(),
): Provider => ({ provide: PROJECT_PHOTOS, useValue: photos })
