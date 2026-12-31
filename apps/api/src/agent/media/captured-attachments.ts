import { basename } from 'node:path'

import { contentTypeOf } from '@dltech/atlas-artifacts'
import {
  contextMediaKindOf,
  EAttachmentStore,
  ECaptureKind,
  EContextFileKind,
  MAX_INLINE_BYTES,
  type Attachment,
  type SourceCapture,
  type ThreadId,
} from '@dltech/atlas-core'
import type { AttachmentCapture, PictureStore } from '@dltech/atlas-host'
import type { DaemonFileSystemPort } from '@dltech/atlas-host'
import type { MediaStore } from '@dltech/atlas-media'

import { messageFileUploadsOf } from '../uploads/message-file-uploads'

export type ThreadCapturePaths = {
  baseDirectory: string
  variables: Readonly<Record<string, string>>
}

export type CapturedAttachmentDeps = {
  userId: string
  pathsOf(threadId: ThreadId): ThreadCapturePaths
  files: Pick<DaemonFileSystemPort, 'readBytes' | 'stat' | 'putFile'>
  mediaStore: MediaStore | null
  pictures: PictureStore
}

const VARIABLE = /\$(?:\{([A-Za-z0-9_]+)\}|([A-Za-z0-9_]+))/g

export const expandPath = (args: {
  path: string
  variables: Readonly<Record<string, string>> | undefined
}): string =>
  args.path.replace(VARIABLE, (whole, braced: string | undefined, bare: string | undefined) => {
    const name = braced ?? bare
    if (name === undefined || args.variables === undefined) return whole
    return args.variables[name] ?? whole
  })

const imageAttachmentOf = (args: {
  ref: SourceCapture
  name: string
  media: { hash: string; mediaType: string; size: number; width?: number; height?: number }
}): Attachment => ({
  id: `media:${args.media.hash}`,
  name: args.name,
  mediaType: args.media.mediaType,
  size: args.media.size,
  source: args.ref.destination,
  reference: true,
  content: { store: EAttachmentStore.Media, hash: args.media.hash },
  ...(args.media.width === undefined && args.media.height === undefined
    ? {}
    : { image: { width: args.media.width, height: args.media.height } }),
})

const fileNameOf = (url: string): string => {
  try {
    const path = url.startsWith('data:') ? '' : new URL(url).pathname
    const name = basename(path)
    return name === '' || name === '.' ? 'image' : name
  } catch {
    return 'image'
  }
}

export const capturedAttachmentsOf = (deps: CapturedAttachmentDeps): AttachmentCapture => {
  const uploadFiles = messageFileUploadsOf({
    userId: deps.userId,
    files: deps.files,
    store: deps.mediaStore,
  })

  const storeImage = async (args: {
    ref: SourceCapture
    signal: AbortSignal
  }): Promise<Attachment | undefined> => {
    if (args.ref.url !== undefined) {
      if (deps.pictures.storeUrl === undefined) return undefined
      const media = await deps.pictures.storeUrl({ url: args.ref.url, signal: args.signal })
      if (media === null || args.signal.aborted) return undefined
      return imageAttachmentOf({ ref: args.ref, name: fileNameOf(args.ref.url), media })
    }
    return undefined
  }

  const captureImage = async (args: {
    ref: SourceCapture
    path: string
    signal: AbortSignal
  }): Promise<Attachment | undefined> => {
    const stat = await deps.files.stat({ path: args.path })
    if (!stat.isFile() || stat.size > MAX_INLINE_BYTES) return undefined
    if (args.signal.aborted) return undefined
    const bytes = await deps.files.readBytes({ path: args.path })
    if (bytes.byteLength > MAX_INLINE_BYTES) return undefined
    if (args.signal.aborted) return undefined
    const media = await deps.pictures.store({
      bytes,
      mediaType: contentTypeOf(basename(args.path)),
      signal: args.signal,
    })
    if (media === null || args.signal.aborted) return undefined
    return imageAttachmentOf({ ref: args.ref, name: basename(args.path), media })
  }

  const captureFile = async (args: {
    ref: SourceCapture
    path: string
    key: string
  }): Promise<Attachment | undefined> => {
    const [upload] = await uploadFiles({ paths: [args.path], key: args.key })
    if (upload === undefined) return undefined
    return {
      id: upload.uploadId,
      name: upload.name,
      mediaType: upload.mediaType,
      size: upload.size,
      source: args.ref.destination,
      reference: true,
      content: {
        store: EAttachmentStore.Upload,
        uploadId: upload.uploadId,
        pathname: upload.pathname,
      },
    }
  }

  const captureRef = async (args: {
    ref: SourceCapture
    key: string
    signal: AbortSignal
    variables: Readonly<Record<string, string>>
  }): Promise<Attachment | undefined> => {
    if (args.ref.url !== undefined) return await storeImage({ ref: args.ref, signal: args.signal })
    if (args.ref.path === undefined) return undefined
    const path = expandPath({ path: args.ref.path, variables: args.variables })
    const isVideoFile = contextMediaKindOf(path) === EContextFileKind.Video
    if (args.ref.kind === ECaptureKind.Image && !isVideoFile)
      return await captureImage({ ref: args.ref, path, signal: args.signal })
    return await captureFile({ ref: args.ref, path, key: `${args.key}:${args.ref.ordinal}` })
  }

  return {
    baseDirectoryOf: (threadId) => deps.pathsOf(threadId).baseDirectory,
    async capture({ refs, key, threadId, signal }) {
      const attachments: Attachment[] = []
      const { variables } = deps.pathsOf(threadId)
      for (const ref of refs) {
        if (signal.aborted) break
        try {
          const attachment = await captureRef({ ref, key, signal, variables })
          if (attachment !== undefined && !signal.aborted) attachments.push(attachment)
        } catch {}
      }
      return attachments
    },
  }
}
