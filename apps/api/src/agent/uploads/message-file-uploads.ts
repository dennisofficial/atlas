import { createHash, randomUUID } from 'node:crypto'
import { basename } from 'node:path'

import { contentTypeOf } from '@dltech/atlas-artifacts'
import {
  isSafeFileName,
  MAX_MESSAGE_UPLOADS,
  SINGLE_PUT_BYTES as MAX_AGENT_UPLOAD_BYTES,
  uploadBlobPathnameOf,
  type FileStat,
  type SaidUpload,
} from '@dltech/atlas-core'
import type { DaemonFileSystemPort } from '@dltech/atlas-host'
import type { MediaStore } from '@dltech/atlas-media'

const UPLOAD_URL_TTL_MS = 15 * 60 * 1000

export type MessageFileUploadArgs = { paths: readonly string[]; key?: string | undefined }

export type MessageFileUploader = (args: MessageFileUploadArgs) => Promise<readonly SaidUpload[]>

export enum EMessageFileUploadFailure {
  NoStore = 'no-store',
  TooManyFiles = 'too-many-files',
  UnsafeName = 'unsafe-name',
  Unreadable = 'unreadable',
  NotAFile = 'not-a-file',
  TooLarge = 'too-large',
}

export class MessageFileUploadError extends Error {
  constructor(
    readonly failure: EMessageFileUploadFailure,
    message: string,
  ) {
    super(message)
    this.name = 'MessageFileUploadError'
  }
}

export type MessageFileUploadsDeps = {
  userId: string
  files: Pick<DaemonFileSystemPort, 'putFile' | 'stat'>
  store: MediaStore | null
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const stableUploadIdOf = (args: { key: string; index: number; name: string }): string => {
  const hex = createHash('sha256')
    .update(`${args.key}\u0000${args.index}\u0000${args.name}`)
    .digest('hex')
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

export const messageFileUploadsOf = (deps: MessageFileUploadsDeps): MessageFileUploader => {
  const statOf = async (path: string): Promise<FileStat> => {
    try {
      return await deps.files.stat({ path })
    } catch (error) {
      throw new MessageFileUploadError(
        EMessageFileUploadFailure.Unreadable,
        `cannot read ${path}: ${messageOf(error)}`,
      )
    }
  }

  const uploadOne = async (args: {
    store: MediaStore
    path: string
    index: number
    key?: string | undefined
  }): Promise<SaidUpload> => {
    const name = basename(args.path)
    if (!isSafeFileName(name)) {
      throw new MessageFileUploadError(
        EMessageFileUploadFailure.UnsafeName,
        `cannot send ${args.path}: "${name}" is not a plain file name`,
      )
    }
    const uploadId =
      args.key === undefined
        ? randomUUID()
        : stableUploadIdOf({ key: args.key, index: args.index, name })
    const pathname = uploadBlobPathnameOf({ userId: deps.userId, uploadId, name })
    const mediaType = contentTypeOf(name)

    const stored = await args.store.head({ pathname })
    if (stored !== null)
      return { uploadId, pathname, name, size: stored.size, mediaType, source: args.path }

    const stat = await statOf(args.path)
    if (!stat.isFile()) {
      throw new MessageFileUploadError(
        EMessageFileUploadFailure.NotAFile,
        `${args.path} is not a file`,
      )
    }
    if (stat.size > MAX_AGENT_UPLOAD_BYTES) {
      throw new MessageFileUploadError(
        EMessageFileUploadFailure.TooLarge,
        `${args.path} is ${stat.size} bytes, over the ${MAX_AGENT_UPLOAD_BYTES} byte limit`,
      )
    }

    const url = await args.store.presignPut({
      pathname,
      maximumSizeInBytes: MAX_AGENT_UPLOAD_BYTES,
      validUntil: Date.now() + UPLOAD_URL_TTL_MS,
    })
    const written = await deps.files.putFile({ path: args.path, url, size: stat.size })
    return { uploadId, pathname, name, size: written.size, mediaType, source: args.path }
  }

  return async ({ paths, key }) => {
    const store = deps.store
    if (store === null) {
      throw new MessageFileUploadError(
        EMessageFileUploadFailure.NoStore,
        'sending files needs the media store, and this host has none',
      )
    }
    if (paths.length > MAX_MESSAGE_UPLOADS) {
      throw new MessageFileUploadError(
        EMessageFileUploadFailure.TooManyFiles,
        `${paths.length} files, over the limit of ${MAX_MESSAGE_UPLOADS}`,
      )
    }
    const uploads: SaidUpload[] = []
    for (const [index, path] of paths.entries()) {
      uploads.push(await uploadOne({ store, path, index, ...(key === undefined ? {} : { key }) }))
    }
    return uploads
  }
}
