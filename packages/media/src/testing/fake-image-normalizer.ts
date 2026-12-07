import { ImageNormalizer, ImageRejectedError, type SquarePhoto } from '../image-normalizer'

const WEBP_MARKER = new TextEncoder().encode('fake-webp:')

export class FakeImageNormalizer extends ImageNormalizer {
  readonly received: Uint8Array[] = []
  rejection: string | undefined

  async squarePhoto(args: { bytes: Uint8Array }): Promise<SquarePhoto> {
    this.received.push(args.bytes)
    if (this.rejection !== undefined) throw new ImageRejectedError(this.rejection)
    const bytes = new Uint8Array(WEBP_MARKER.byteLength + args.bytes.byteLength)
    bytes.set(WEBP_MARKER)
    bytes.set(args.bytes, WEBP_MARKER.byteLength)
    return { bytes, mediaType: 'image/webp' }
  }
}
