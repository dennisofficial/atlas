import { MultipartUpload, type MultipartReply } from '@dltech/atlas-client/session'
import type { PickedFile } from './attachment-plan'
import { readRangeOf } from './put-bytes'

export async function createMultipart(args: {
  reply: MultipartReply
  file: PickedFile
  onProgress: (fraction: number) => void
}): Promise<MultipartUpload> {
  return new MultipartUpload({
    reply: args.reply,
    read: await readRangeOf(args.file),
    onProgress: args.onProgress,
  })
}
