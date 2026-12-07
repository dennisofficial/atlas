export type GalleryClose = { owner: string; photoId: string }

type TListener = (close: GalleryClose) => void

const listeners = new Set<TListener>()

export const publishGalleryClose = (close: GalleryClose) => {
  for (const listener of listeners) listener(close)
}

export const subscribeGalleryClose = (listener: TListener): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
