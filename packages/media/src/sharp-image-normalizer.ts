import { imageMediaType, imageSize } from '@dltech/atlas-core'
import sharp from 'sharp'
import {
  ImageNormalizer,
  ImageRejectedError,
  MAX_PHOTO_INPUT_BYTES,
  MAX_PHOTO_INPUT_EDGE,
  SQUARE_PHOTO_EDGE,
  type SquarePhoto,
} from './image-normalizer'

const WEBP_QUALITY = 85

export function assertPhotoInput(bytes: Uint8Array): void {
  if (bytes.byteLength === 0) throw new ImageRejectedError('the image is empty')
  if (bytes.byteLength > MAX_PHOTO_INPUT_BYTES) {
    throw new ImageRejectedError(`the image is larger than ${MAX_PHOTO_INPUT_BYTES} bytes`)
  }
  const mediaType = imageMediaType(bytes)
  if (mediaType === null) {
    throw new ImageRejectedError('the image is not a PNG, JPEG, GIF or WebP')
  }
  const size = imageSize({ bytes, mediaType })
  if (size === null || size.width < 1 || size.height < 1) {
    throw new ImageRejectedError('the image has no readable size')
  }
  if (size.width > MAX_PHOTO_INPUT_EDGE || size.height > MAX_PHOTO_INPUT_EDGE) {
    throw new ImageRejectedError(`the image is wider or taller than ${MAX_PHOTO_INPUT_EDGE} px`)
  }
}

export class SharpImageNormalizer extends ImageNormalizer {
  async squarePhoto(args: { bytes: Uint8Array }): Promise<SquarePhoto> {
    assertPhotoInput(args.bytes)
    try {
      const output = await sharp(args.bytes, {
        pages: 1,
        limitInputPixels: MAX_PHOTO_INPUT_EDGE * MAX_PHOTO_INPUT_EDGE,
      })
        .rotate()
        .resize(SQUARE_PHOTO_EDGE, SQUARE_PHOTO_EDGE, { fit: 'cover', position: 'centre' })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer()
      return { bytes: new Uint8Array(output), mediaType: 'image/webp' }
    } catch (error) {
      if (error instanceof ImageRejectedError) throw error
      throw new ImageRejectedError('the image could not be decoded')
    }
  }
}
