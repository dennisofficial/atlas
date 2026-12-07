import { MAX_PROJECT_PHOTO_UPLOAD_BYTES } from '@dltech/atlas-wire/web'

import { base64OfBytes, PHOTO_MAX_SIDE, squareCropOf } from './photo-downscale'

const QUALITY = 0.85

const blobOf = (args: { canvas: HTMLCanvasElement; type: string }): Promise<Blob | null> =>
  new Promise((resolve) => args.canvas.toBlob(resolve, args.type, QUALITY))

async function encodeCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const webp = await blobOf({ canvas, type: 'image/webp' })
  if (webp !== null && webp.type === 'image/webp') return webp
  const jpeg = await blobOf({ canvas, type: 'image/jpeg' })
  if (jpeg === null) throw new Error('Could not encode the photo')
  return jpeg
}

export async function downscalePhoto(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const crop = squareCropOf({
    width: bitmap.width,
    height: bitmap.height,
    maxSide: PHOTO_MAX_SIDE,
  })
  const canvas = document.createElement('canvas')
  canvas.width = crop.size
  canvas.height = crop.size
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('Could not read the photo')
  context.drawImage(bitmap, crop.sx, crop.sy, crop.side, crop.side, 0, 0, crop.size, crop.size)
  bitmap.close()
  const blob = await encodeCanvas(canvas)
  if (blob.size > MAX_PROJECT_PHOTO_UPLOAD_BYTES) throw new Error('The photo is too large')
  return base64OfBytes(new Uint8Array(await blob.arrayBuffer()))
}
