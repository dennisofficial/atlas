import { MAX_MESSAGE_UPLOADS, usesMultipartUpload } from '@dltech/atlas-core'

import { isImageFile } from '@/features/threads/data/composer-images'

const isMediaImage = (file: File): boolean => isImageFile(file) && !usesMultipartUpload(file.size)

export function routeAttachments(args: { files: readonly File[]; held: number }): {
  images: File[]
  others: File[]
  droppedOverflow: boolean
} {
  const room = Math.max(0, MAX_MESSAGE_UPLOADS - args.held)
  const accepted = args.files.slice(0, room)
  return {
    images: accepted.filter(isMediaImage),
    others: accepted.filter((file) => !isMediaImage(file)),
    droppedOverflow: args.files.length > room,
  }
}
