import type { ImageNormalizer } from './image-normalizer'
import type { MediaStore } from './media-store'
import { sha256Hex } from './media-validation'

export const PROJECT_PHOTO_FILE_PATTERN = /^[0-9a-f]{64}\.webp$/

export const PROJECT_PHOTO_ROUTE_PREFIX = '/v1/project-photos'

export const projectPhotoFileOf = (bytes: Uint8Array): string => `${sha256Hex(bytes)}.webp`

export const projectPhotoPathnameOf = (file: string): string => `project-photos/${file}`

export const projectPhotoUrlOf = (args: { publicUrl: string; file: string }): string =>
  `${args.publicUrl.replace(/\/+$/, '')}${PROJECT_PHOTO_ROUTE_PREFIX}/${args.file}`

export async function storeProjectPhoto(args: {
  store: MediaStore
  normalizer: ImageNormalizer
  bytes: Uint8Array
}): Promise<string> {
  const photo = await args.normalizer.squarePhoto({ bytes: args.bytes })
  const file = projectPhotoFileOf(photo.bytes)
  await args.store.put({
    pathname: projectPhotoPathnameOf(file),
    bytes: photo.bytes,
    mediaType: photo.mediaType,
  })
  return file
}
