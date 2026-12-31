import { describe, expect, it } from 'bun:test'

import {
  dataUriBytesOf,
  galleryOfId,
  galleryPositionOf,
  PHOTO_STORE_LIMIT,
  putGallery,
  photoFileNameOf,
  singlePhotoGalleryOf,
  subscribeGalleries,
  updateGalleryPhotos,
} from '../photo-store'
import { EGallerySource, type GalleryPhoto } from '../gallery'
import {
  chromeVisibleAfter,
  DISMISS_PULL,
  DOUBLE_TAP_MAX_DELAY_MS,
  DOUBLE_TAP_SCALE,
  EPhotoChromeEvent,
  isDoubleTap,
  isPagerZoomed,
  shouldDismiss,
  zoomedInBy,
  zoomedOutBy,
  zoomRectOf,
} from '../photo-zoom'

const viewport = { width: 400, height: 800 }

const photoOf = (id: string): GalleryPhoto => ({
  id,
  rowId: 'row',
  name: `${id}.png`,
  source: { kind: EGallerySource.Ready, uri: `https://x/${id}.png` },
})

describe('zoomRectOf', () => {
  it('zooms in around the tapped point', () => {
    const rect = zoomRectOf({ point: { x: 200, y: 400 }, viewport, zoomScale: 1 })
    const width = 400 / DOUBLE_TAP_SCALE
    const height = 800 / DOUBLE_TAP_SCALE
    expect(rect).toEqual({ x: 200 - width / 2, y: 400 - height / 2, width, height })
  })

  it('keeps the zoom rect inside the photo near an edge', () => {
    const rect = zoomRectOf({ point: { x: 2, y: 799 }, viewport, zoomScale: 1 })
    expect(rect.x).toBe(0)
    expect(rect.y + rect.height).toBe(800)
  })

  it('zooms back out to the whole photo when it is zoomed', () => {
    expect(zoomRectOf({ point: { x: 10, y: 10 }, viewport, zoomScale: 3 })).toEqual({
      x: 0,
      y: 0,
      ...viewport,
    })
  })
})

describe('shouldDismiss', () => {
  it('closes on a long pull down at full size', () => {
    expect(shouldDismiss({ pullY: -DISMISS_PULL, zoomScale: 1 })).toBe(true)
  })

  it('stays open on a short pull or while zoomed', () => {
    expect(shouldDismiss({ pullY: -DISMISS_PULL + 1, zoomScale: 1 })).toBe(false)
    expect(shouldDismiss({ pullY: -400, zoomScale: 2 })).toBe(false)
  })
})

describe('photo store', () => {
  it('hands back a gallery by its id and forgets the oldest past the limit', () => {
    const gallery = singlePhotoGalleryOf({ uri: 'https://x/a.png', name: 'a.png' })
    const first = putGallery(gallery)
    expect(galleryOfId(first)?.photos.map((photo) => photo.name)).toEqual(['a.png'])
    expect(galleryOfId(first)?.index).toBe(0)
    for (let index = 0; index < PHOTO_STORE_LIMIT; index += 1)
      putGallery(singlePhotoGalleryOf({ uri: `https://x/${index}.png`, name: `${index}.png` }))
    expect(galleryOfId(first)).toBeUndefined()
    expect(galleryOfId(undefined)).toBeUndefined()
  })

  it('names a shared photo with an extension iOS can read', () => {
    const uri = 'https://files.example/shot.webp?sig=1'
    expect(photoFileNameOf({ name: 'my shot (1).png', uri })).toBe('my shot (1).png')
    expect(photoFileNameOf({ name: 'Image', uri })).toBe('Image.webp')
    expect(photoFileNameOf({ name: 'A chart', mediaType: 'image/jpeg', uri })).toBe('A chart.jpg')
    expect(photoFileNameOf({ name: '', uri: 'data:image/png;base64,AQID' })).toBe('photo.png')
    expect(photoFileNameOf({ name: 'Image', uri: 'https://files.example/raw' })).toBe('Image')
  })

  it('decodes the bytes of a base64 data uri', () => {
    expect(dataUriBytesOf('data:image/png;base64,AQID')).toEqual(new Uint8Array([1, 2, 3]))
    expect(dataUriBytesOf('https://x/a.png')).toBeUndefined()
  })

  it('replaces the photos of an open gallery and tells each subscriber', () => {
    const id = putGallery({ photos: [photoOf('a')], index: 0 })
    const before = galleryOfId(id)
    let heard = 0
    const unsubscribe = subscribeGalleries(() => {
      heard += 1
    })
    before?.uris.set('a', 'https://x/a.png')
    updateGalleryPhotos({ id, photos: [photoOf('a'), photoOf('b')] })
    updateGalleryPhotos({ id: 'gallery-missing', photos: [] })
    unsubscribe()
    updateGalleryPhotos({ id, photos: [photoOf('a')] })

    expect(heard).toBe(1)
    expect(galleryOfId(id)).not.toBe(before)
    expect(galleryOfId(id)?.photos.map((photo) => photo.id)).toEqual(['a'])
    expect(galleryOfId(id)?.uris.get('a')).toBe('https://x/a.png')
  })
})

describe('galleryPositionOf', () => {
  const photos = ['older', 'a', 'b', 'c'].map(photoOf)

  it('keeps the viewed image when images arrive before it', () => {
    expect(galleryPositionOf({ photos, photoId: 'b', fallback: 1 })).toBe(2)
  })

  it('falls back to the last index, inside the gallery, when the image is gone', () => {
    expect(galleryPositionOf({ photos, photoId: 'gone', fallback: 1 })).toBe(1)
    expect(galleryPositionOf({ photos, photoId: 'gone', fallback: 9 })).toBe(3)
    expect(galleryPositionOf({ photos: [], photoId: undefined, fallback: 2 })).toBe(0)
  })
})

describe('isPagerZoomed', () => {
  it('holds a zoom only for the photo and width it started on', () => {
    const zoom = { width: 400, photoId: 'a' }
    expect(isPagerZoomed({ zoom, width: 400, photoId: 'a' })).toBe(true)
    expect(isPagerZoomed({ zoom, width: 800, photoId: 'a' })).toBe(false)
    expect(isPagerZoomed({ zoom, width: 400, photoId: 'b' })).toBe(false)
    expect(isPagerZoomed({ zoom: undefined, width: 400, photoId: 'a' })).toBe(false)
  })
})

describe('zoomedInBy', () => {
  it('fires once, when the photo first leaves its fit size', () => {
    expect(zoomedInBy({ previousScale: 1, nextScale: 1.5 })).toBe(true)
    expect(zoomedInBy({ previousScale: 1.5, nextScale: 2 })).toBe(false)
    expect(zoomedInBy({ previousScale: 2, nextScale: 1 })).toBe(false)
    expect(zoomedInBy({ previousScale: 1, nextScale: 1.005 })).toBe(false)
  })

  it('reports the return to fit size once', () => {
    expect(zoomedOutBy({ previousScale: 2, nextScale: 1 })).toBe(true)
    expect(zoomedOutBy({ previousScale: 1, nextScale: 1 })).toBe(false)
    expect(zoomedOutBy({ previousScale: 3, nextScale: 2 })).toBe(false)
  })
})

describe('chromeVisibleAfter', () => {
  it('toggles the controls on a tap', () => {
    expect(chromeVisibleAfter({ visible: true, event: EPhotoChromeEvent.Tap })).toBe(false)
    expect(chromeVisibleAfter({ visible: false, event: EPhotoChromeEvent.Tap })).toBe(true)
  })

  it('hides the controls when the photo zooms in', () => {
    expect(chromeVisibleAfter({ visible: true, event: EPhotoChromeEvent.ZoomedIn })).toBe(false)
    expect(chromeVisibleAfter({ visible: false, event: EPhotoChromeEvent.ZoomedIn })).toBe(false)
  })
})

describe('isDoubleTap', () => {
  it('counts a second tap inside the window', () => {
    expect(isDoubleTap({ previousAt: 1_000, at: 1_000 + DOUBLE_TAP_MAX_DELAY_MS })).toBe(true)
  })

  it('does not count a first tap or a slow second tap', () => {
    expect(isDoubleTap({ previousAt: undefined, at: 1_000 })).toBe(false)
    expect(isDoubleTap({ previousAt: 1_000, at: 1_001 + DOUBLE_TAP_MAX_DELAY_MS })).toBe(false)
  })
})
