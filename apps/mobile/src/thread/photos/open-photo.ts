import { router } from 'expo-router'

import { type Gallery, type Photo, putGallery, singlePhotoGalleryOf } from './photo-store'

export const openGallery = (
  gallery: Omit<Gallery, 'uris'> & { uris?: Map<string, string> },
): string => {
  const id = putGallery(gallery)
  router.push({ pathname: '/photo', params: { id } })
  return id
}

export const openPhoto = (photo: Photo) => {
  openGallery(singlePhotoGalleryOf(photo))
}
