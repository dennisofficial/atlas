import { randomUUID } from 'node:crypto'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import {
  safeUploadName,
  type ComposerUploadDownloadReply,
  type ComposerUploadPresignReply,
  type ComposerUploadPreviewReply,
} from '@dltech/atlas-wire'
import {
  EContextFileKind,
  SINGLE_PUT_BYTES,
  contextFileKindOf,
  contextMediaKindOf,
  contextMimeOf,
  isSafeFileName,
  uploadBlobPathnameOf,
  uploadBlobPrefixOf,
  usesMultipartUpload,
} from '@dltech/atlas-core'
import { LIVE_OP_MAX_BYTES, type ContextMirrorFile } from '@dltech/atlas-protocol'
import { db } from '@dltech/atlas-db'
import { ComposerUploadBlobStore } from './composer-upload-blob-store'
import { referencedByDraft } from './referenced-uploads'

const UPLOAD_ID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const decoder = new TextDecoder()

type ReferencedKind = Exclude<EContextFileKind, EContextFileKind.Text>

type ReferencedFile = Exclude<ContextMirrorFile, { type: 'text' } | { type: 'pending' }>

const REFERENCED_FILE_BY_KIND: Record<
  ReferencedKind,
  (shape: {
    path: string
    mime: string
    bytes: number
    url: string
    downloadUrl: string
  }) => ReferencedFile
> = {
  [EContextFileKind.Image]: (shape) => ({ type: 'image', ...shape }),
  [EContextFileKind.Binary]: (shape) => ({ type: 'binary', ...shape }),
  [EContextFileKind.Video]: (shape) => ({ type: 'video', ...shape }),
  [EContextFileKind.Audio]: (shape) => ({ type: 'audio', ...shape }),
}

function assertOwnPathname(args: { userId: string; pathname: string }): void {
  if (!args.pathname.startsWith(uploadBlobPrefixOf(args.userId))) {
    throw new BadRequestException('pathname does not belong to this account')
  }
}

@Injectable()
export class ComposerUploadsService {
  constructor(private readonly blobs: ComposerUploadBlobStore) {}

  async presign(args: {
    userId: string
    name: string
    size: number
    mediaType: string
  }): Promise<ComposerUploadPresignReply> {
    const uploadId = randomUUID()
    const name = safeUploadName(args.name)
    const pathname = uploadBlobPathnameOf({ userId: args.userId, uploadId, name })
    const multipart = usesMultipartUpload(args.size)
    const { uploadUrl, validUntil } = await this.blobs.presignUpload({
      pathname,
      maximumSizeInBytes: multipart ? args.size : SINGLE_PUT_BYTES,
    })
    return {
      upload: {
        uploadId,
        pathname,
        name,
        size: args.size,
        mediaType: args.mediaType,
      },
      uploadUrl,
      validUntil,
    }
  }

  async discard(args: { userId: string; pathname: string }): Promise<void> {
    assertOwnPathname(args)
    const referenced = await referencedByDraft({
      reader: db,
      userId: args.userId,
      pathname: args.pathname,
    })
    if (referenced) return
    await this.blobs.delete({ pathnames: [args.pathname] })
  }

  async download(args: {
    userId: string
    threadId: string
    pathname: string
    forceDownload?: boolean | undefined
  }): Promise<ComposerUploadDownloadReply> {
    assertOwnPathname(args)
    const blob = await this.blobs.head({ pathname: args.pathname })
    if (blob === null) return { found: false }
    const { downloadUrl } = await this.blobs.presignDownload({
      pathname: args.pathname,
      forceDownload: args.forceDownload === true,
    })
    return { found: true, downloadUrl, size: blob.size }
  }

  async preview(args: {
    userId: string
    uploadId: string
    name: string
  }): Promise<ComposerUploadPreviewReply> {
    if (!UPLOAD_ID_SHAPE.test(args.uploadId) || !isSafeFileName(args.name)) {
      throw new BadRequestException('upload is not addressable')
    }
    const pathname = uploadBlobPathnameOf({
      userId: args.userId,
      uploadId: args.uploadId,
      name: args.name,
    })
    const blob = await this.blobs.head({ pathname })
    if (blob === null) throw new NotFoundException('upload not found')
    const media = contextMediaKindOf(args.name)
    const bytes =
      media === null && blob.size > 0
        ? await this.blobs.read({ pathname, maxBytes: LIVE_OP_MAX_BYTES })
        : null
    if (media === null && blob.size > 0 && bytes === null) {
      throw new NotFoundException('upload not found')
    }
    const kind =
      media ??
      (bytes === null ? EContextFileKind.Text : contextFileKindOf({ path: args.name, head: bytes }))
    if (kind === EContextFileKind.Text) {
      const head = bytes ?? new Uint8Array()
      return {
        file: {
          type: 'text',
          path: args.name,
          content: decoder.decode(head),
          truncated: blob.size > head.length,
          bytes: blob.size,
        },
        pathname,
      }
    }
    return {
      file: await this.referenceOf({ kind, name: args.name, size: blob.size, pathname }),
      pathname,
    }
  }

  private async referenceOf(args: {
    kind: ReferencedKind
    name: string
    size: number
    pathname: string
  }): Promise<ReferencedFile> {
    const { downloadUrl: url } = await this.blobs.presignDownload({ pathname: args.pathname })
    const { downloadUrl } = await this.blobs.presignDownload({
      pathname: args.pathname,
      forceDownload: true,
    })
    return REFERENCED_FILE_BY_KIND[args.kind]({
      path: args.name,
      mime: contextMimeOf(args.name),
      bytes: args.size,
      url,
      downloadUrl,
    })
  }
}
