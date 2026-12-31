import { EGallerySource, type GalleryPhoto } from './gallery'

export const PHOTO_STORE_LIMIT = 24

export type Photo = {
  uri: string
  name: string
  mediaType?: string | undefined
  size?: number | undefined
  width?: number | undefined
  height?: number | undefined
}

export type Gallery = {
  photos: readonly GalleryPhoto[]
  index: number
  owner?: string | undefined
  sessionId?: string | undefined
  threadId?: string | undefined
  uris: Map<string, string>
}

const galleries = new Map<string, Gallery>()
const listeners = new Set<() => void>()
let sequence = 0

const notify = () => {
  for (const listener of listeners) listener()
}

export const putGallery = (gallery: Omit<Gallery, 'uris'> & { uris?: Map<string, string> }) => {
  sequence += 1
  const id = `gallery-${sequence}`
  galleries.set(id, { ...gallery, uris: gallery.uris ?? new Map() })
  if (galleries.size > PHOTO_STORE_LIMIT) {
    const oldest = galleries.keys().next()
    if (!oldest.done) galleries.delete(oldest.value)
  }
  return id
}

export const galleryOfId = (id: string | undefined): Gallery | undefined =>
  id === undefined ? undefined : galleries.get(id)

export const updateGalleryPhotos = (args: { id: string; photos: readonly GalleryPhoto[] }) => {
  const gallery = galleries.get(args.id)
  if (gallery === undefined || gallery.photos === args.photos) return
  galleries.set(args.id, { ...gallery, photos: args.photos })
  notify()
}

export const subscribeGalleries = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const galleryPositionOf = (args: {
  photos: readonly GalleryPhoto[]
  photoId: string | undefined
  fallback: number
}): number => {
  const found = args.photos.findIndex((photo) => photo.id === args.photoId)
  if (found >= 0) return found
  return Math.min(Math.max(args.fallback, 0), Math.max(args.photos.length - 1, 0))
}

export const singlePhotoGalleryOf = (photo: Photo): Omit<Gallery, 'uris'> => ({
  photos: [
    {
      id: photo.uri,
      rowId: '',
      name: photo.name,
      source: { kind: EGallerySource.Ready, uri: photo.uri },
      mediaType: photo.mediaType,
      size: photo.size,
      width: photo.width,
      height: photo.height,
    },
  ],
  index: 0,
})

const IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp|heic|heif|avif|bmp|tiff?|svg)$/i

const EXTENSION_OF_MIME: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/svg+xml': 'svg',
}

export const photoFileNameOf = (args: {
  name: string
  mediaType?: string | undefined
  uri: string
}): string => {
  const name = args.name.trim() === '' ? 'photo' : args.name
  if (IMAGE_EXTENSION.test(name)) return name
  const mime = args.mediaType ?? /^data:([^;,]+)/.exec(args.uri)?.[1]
  const extension =
    EXTENSION_OF_MIME[mime ?? ''] ?? IMAGE_EXTENSION.exec(args.uri.split(/[?#]/)[0] ?? '')?.[1]
  return extension === undefined ? name : `${name}.${extension}`
}

export const dataUriBytesOf = (uri: string): Uint8Array | undefined => {
  const match = /^data:[^;,]*;base64,(.*)$/s.exec(uri)
  if (match?.[1] === undefined) return undefined
  return Uint8Array.from(atob(match[1]), (char) => char.charCodeAt(0))
}
