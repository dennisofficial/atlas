export const PHOTO_MAX_SIDE = 512
export const PHOTO_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp'

export interface SquareCrop {
  sx: number
  sy: number
  side: number
  size: number
}

export function squareCropOf(args: { width: number; height: number; maxSide: number }): SquareCrop {
  const side = Math.min(args.width, args.height)
  return {
    sx: Math.floor((args.width - side) / 2),
    sy: Math.floor((args.height - side) / 2),
    side,
    size: Math.min(side, args.maxSide),
  }
}

const CHUNK = 0x8000

export function base64OfBytes(bytes: Uint8Array): string {
  let binary = ''
  for (let start = 0; start < bytes.length; start += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK))
  }
  return btoa(binary)
}
