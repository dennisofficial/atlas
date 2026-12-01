import type { SaidUpload } from '@dltech/atlas-core'
import { FakeMediaStore } from '@dltech/atlas-media/testing'

import {
  EMessageFileUploadFailure,
  messageFileUploadsOf,
  MessageFileUploadError,
  type MessageFileUploader,
} from '../message-file-uploads'

export const USER = 'user-1'
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const PUT_ORIGIN = 'https://blob.fake/put/'

export const encoder = new TextEncoder()

type Entry = { bytes?: Uint8Array; size?: number; isFile?: boolean }

export class RecordingStore extends FakeMediaStore {
  readonly presigned: { pathname: string; maximumSizeInBytes: number }[] = []

  override async presignPut(args: {
    pathname: string
    maximumSizeInBytes: number
    validUntil: number
  }): Promise<string> {
    this.presigned.push({
      pathname: args.pathname,
      maximumSizeInBytes: args.maximumSizeInBytes,
    })
    return `${PUT_ORIGIN}${args.pathname}`
  }

  receive(args: { pathname: string; bytes: Uint8Array }): void {
    this.blobs.set(args.pathname, args.bytes.byteLength)
    this.contents.set(args.pathname, args.bytes)
  }
}

export class BrokenStore extends RecordingStore {
  override async presignPut(): Promise<string> {
    throw new Error('store down')
  }
}

export const setup = (entries: Record<string, Entry> = {}, store = new RecordingStore()) => {
  const calls = {
    stat: [] as string[],
    put: [] as { path: string; url: string; size: number }[],
  }
  const files = {
    stat: async ({ path }: { path: string }) => {
      calls.stat.push(path)
      const entry = entries[path]
      if (entry === undefined) throw new Error(`ENOENT: ${path}`)
      const size = entry.size ?? entry.bytes?.byteLength ?? 0
      const isFile = entry.isFile ?? true
      return {
        size,
        mode: 0o644,
        mtimeMs: 0,
        isFile: () => isFile,
        isDirectory: () => !isFile,
      }
    },
    putFile: async (args: { path: string; url: string; size: number }) => {
      calls.put.push(args)
      const entry = entries[args.path]
      if (entry?.bytes === undefined) throw new Error(`ENOENT: ${args.path}`)
      store.receive({ pathname: args.url.slice(PUT_ORIGIN.length), bytes: entry.bytes })
      return { sha256: 'd'.repeat(64), size: entry.bytes.byteLength }
    },
  }
  const uploads = messageFileUploadsOf({ userId: USER, files, store })
  return { uploads, store, calls, entries }
}

export const uploadOf = (upload: SaidUpload | undefined): SaidUpload => {
  if (upload === undefined) throw new Error('expected an upload')
  return upload
}

export const one = async (args: {
  uploads: MessageFileUploader
  path: string
  key?: string
}): Promise<SaidUpload> => {
  const sent = await args.uploads(
    args.key === undefined ? { paths: [args.path] } : { paths: [args.path], key: args.key },
  )
  return uploadOf(sent[0])
}

export const failureOf = async (work: Promise<unknown>): Promise<EMessageFileUploadFailure> => {
  const error = await work.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  if (!(error instanceof MessageFileUploadError))
    throw new Error(`expected a refusal, got ${error}`)
  return error.failure
}
