import { BadRequestException } from '@nestjs/common'
import { isOwnedUpload, type SaidUpload } from '@dltech/atlas-core'
import type { MediaStore } from '@dltech/atlas-media'

export async function attachedUploads(args: {
  store: MediaStore
  userId: string
  uploads: readonly SaidUpload[]
}): Promise<SaidUpload[]> {
  return Promise.all(
    args.uploads.map(async (upload) => {
      if (!isOwnedUpload({ upload, userId: args.userId })) {
        throw new BadRequestException(`file ${upload.name} does not belong to this account`)
      }
      const head = await args.store.head({ pathname: upload.pathname })
      if (head === null) throw new BadRequestException(`file ${upload.name} was not uploaded`)
      return { ...upload, size: head.size }
    }),
  )
}
