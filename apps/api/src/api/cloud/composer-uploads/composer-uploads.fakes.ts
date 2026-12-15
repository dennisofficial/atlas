import { usesMultipartUpload } from '@dltech/atlas-core'
import { ComposerUploadBlobStore } from './composer-upload-blob-store'

export type RecordedPresign = {
  pathname: string
  maximumSizeInBytes: number
  multipart: boolean
}

export class FakeComposerUploadBlobStore extends ComposerUploadBlobStore {
  readonly uploaded = new Map<string, { size: number; uploadedAt: Date }>()
  readonly presigned: RecordedPresign[] = []
  readonly deleted: string[] = []

  reset(): void {
    this.uploaded.clear()
    this.presigned.length = 0
    this.deleted.length = 0
  }

  async presignUpload(args: { pathname: string; maximumSizeInBytes: number }) {
    const multipart = usesMultipartUpload(args.maximumSizeInBytes)
    this.presigned.push({
      pathname: args.pathname,
      maximumSizeInBytes: args.maximumSizeInBytes,
      multipart,
    })
    return {
      uploadUrl: `https://blob.test/put/${args.pathname}${multipart ? '/mpu' : ''}`,
      validUntil: Date.now() + 900_000,
    }
  }

  async head(args: { pathname: string }) {
    const found = this.uploaded.get(args.pathname)
    return found === undefined ? null : { size: found.size }
  }

  async presignDownload(args: { pathname: string }) {
    return { downloadUrl: `https://blob.test/get/${args.pathname}?sig=1` }
  }

  async delete(args: { pathnames: string[] }): Promise<void> {
    for (const pathname of args.pathnames) {
      this.deleted.push(pathname)
      this.uploaded.delete(pathname)
    }
  }
}
