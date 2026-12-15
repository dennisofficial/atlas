import { usesMultipartUpload, type SaidUpload } from '@dltech/atlas-core'
import type { MultipartReply, MultipartUpload } from './multipart-upload'
import type { UploadHandle } from './session-media'

export class AttachmentTransfers {
  private readonly handles = new Map<string, UploadHandle>()
  private readonly checkpoints = new Map<string, MultipartUpload>()

  cancel(id: string): void {
    this.handles.get(id)?.abort()
    this.handles.delete(id)
    this.checkpoints.delete(id)
  }

  clear(): void {
    for (const handle of this.handles.values()) handle.abort()
    this.handles.clear()
    this.checkpoints.clear()
  }

  async upload(args: {
    id: string
    presign: () => Promise<MultipartReply>
    holds: () => boolean
    discard: (pathname: string) => void
    multipart: (reply: MultipartReply) => MultipartUpload | Promise<MultipartUpload>
    put: (url: string) => UploadHandle
  }): Promise<SaidUpload | undefined> {
    const { id } = args
    let transfer = this.checkpoints.get(id)
    if (transfer?.expired) {
      this.checkpoints.delete(id)
      transfer = undefined
    }
    const reply = transfer?.reply ?? (await args.presign())
    if (args.holds() && !transfer && usesMultipartUpload(reply.upload.size)) {
      transfer = await args.multipart(reply)
    }
    if (!args.holds()) {
      args.discard(reply.upload.pathname)
      return
    }
    if (transfer) this.checkpoints.set(id, transfer)
    const handle = transfer?.start() ?? args.put(reply.uploadUrl)
    this.handles.set(id, handle)
    try {
      await handle.done
      this.checkpoints.delete(id)
      if (args.holds()) return reply.upload
      args.discard(reply.upload.pathname)
    } finally {
      this.handles.delete(id)
    }
  }
}
