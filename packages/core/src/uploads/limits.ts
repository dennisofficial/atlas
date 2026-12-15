export const SINGLE_PUT_BYTES = 100 * 1024 * 1024
export const MAX_MESSAGE_UPLOADS = 20
export const UPLOADS_DIR = 'uploads'

const MIB = 1024 * 1024
const MULTIPART_PART_FLOOR_BYTES = 8 * MIB
const MULTIPART_MAX_PARTS = 10_000

export function usesMultipartUpload(size: number): boolean {
  return size > SINGLE_PUT_BYTES
}

export function multipartPartSize(size: number): number {
  const perPart = Math.ceil(size / MULTIPART_MAX_PARTS / MIB) * MIB
  return Math.max(MULTIPART_PART_FLOOR_BYTES, perPart)
}
