import { MAX_API_EDGE, MAX_INLINE_BYTES } from '@dltech/atlas-core'

export const SQUARE_PHOTO_EDGE = 256
export const MAX_PHOTO_INPUT_BYTES = MAX_INLINE_BYTES
export const MAX_PHOTO_INPUT_EDGE = MAX_API_EDGE

export type SquarePhoto = { bytes: Uint8Array; mediaType: 'image/webp' }

export class ImageRejectedError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = 'ImageRejectedError'
  }
}

export abstract class ImageNormalizer {
  abstract squarePhoto(args: { bytes: Uint8Array }): Promise<SquarePhoto>
}
