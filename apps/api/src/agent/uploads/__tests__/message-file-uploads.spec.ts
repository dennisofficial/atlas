import { describe, expect, it } from 'bun:test'

import {
  isOwnedUpload,
  MAX_MESSAGE_UPLOADS,
  MAX_UPLOAD_BYTES,
  type SaidUpload,
} from '@dltech/atlas-core'
import { FakeMediaStore } from '@dltech/atlas-media/testing'

import {
  EMessageFileUploadFailure,
  messageFileUploadsOf,
  MessageFileUploadError,
  type MessageFileUploader,
} from '../message-file-uploads'

const USER = 'user-1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const PUT_ORIGIN = 'https://blob.fake/put/'

type Entry = { bytes?: Uint8Array; size?: number; isFile?: boolean }

const encoder = new TextEncoder()

class RecordingStore extends FakeMediaStore {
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

class BrokenStore extends RecordingStore {
  override async presignPut(): Promise<string> {
    throw new Error('store down')
  }
}

const setup = (entries: Record<string, Entry> = {}, store = new RecordingStore()) => {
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

const uploadOf = (upload: SaidUpload | undefined): SaidUpload => {
  if (upload === undefined) throw new Error('expected an upload')
  return upload
}

const one = async (args: {
  uploads: MessageFileUploader
  path: string
  key?: string
}): Promise<SaidUpload> => {
  const sent = await args.uploads(
    args.key === undefined ? { paths: [args.path] } : { paths: [args.path], key: args.key },
  )
  return uploadOf(sent[0])
}

const failureOf = async (work: Promise<unknown>): Promise<EMessageFileUploadFailure> => {
  const error = await work.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  if (!(error instanceof MessageFileUploadError))
    throw new Error(`expected a refusal, got ${error}`)
  return error.failure
}

describe('messageFileUploadsOf', () => {
  it('stores a binary file and returns its reference, with no bytes in it', async () => {
    const bytes = new Uint8Array([0, 1, 2, 255])
    const { uploads, store } = setup({ '/work/shot.png': { bytes } })

    const upload = await one({ uploads, path: '/work/shot.png' })

    expect(upload.name).toBe('shot.png')
    expect(upload.size).toBe(4)
    expect(upload.mediaType).toBe('image/png')
    expect(upload.pathname).toBe(`composer-uploads/${USER}/${upload.uploadId}/shot.png`)
    expect(Object.keys(upload).sort()).toEqual([
      'mediaType',
      'name',
      'pathname',
      'size',
      'uploadId',
    ])
    expect([...(store.contents.get(upload.pathname) ?? [])]).toEqual([0, 1, 2, 255])
  })

  it('lands the bytes with one presigned put from the sandbox, not through the host', async () => {
    const bytes = new Uint8Array([0, 1, 2, 255])
    const { uploads, store, calls } = setup({ '/work/shot.png': { bytes } })

    const upload = await one({ uploads, path: '/work/shot.png' })

    expect(store.presigned).toEqual([
      { pathname: upload.pathname, maximumSizeInBytes: MAX_UPLOAD_BYTES },
    ])
    expect(calls.put).toEqual([
      { path: '/work/shot.png', url: `${PUT_ORIGIN}${upload.pathname}`, size: 4 },
    ])
  })

  it("keeps a text file's name and a useful media type", async () => {
    const { uploads, store } = setup({ '/repo/NOTES.md': { bytes: encoder.encode('# hello') } })

    const upload = await one({ uploads, path: '/repo/NOTES.md' })

    expect(upload).toMatchObject({
      name: 'NOTES.md',
      size: 7,
      mediaType: 'text/markdown; charset=utf-8',
    })
    expect(store.contents.get(upload.pathname)).toEqual(encoder.encode('# hello'))
  })

  it('falls back to a binary media type for an unknown extension', async () => {
    const { uploads } = setup({ '/work/archive.heic': { bytes: new Uint8Array([7]) } })

    expect((await one({ uploads, path: '/work/archive.heic' })).mediaType).toBe(
      'application/octet-stream',
    )
  })

  it('writes an owned upload the receiving sandbox can place', async () => {
    const { uploads } = setup({ '/work/a.pdf': { bytes: new Uint8Array([1]) } })

    const upload = await one({ uploads, path: '/work/a.pdf' })

    expect(upload.uploadId).toMatch(UUID)
    expect(isOwnedUpload({ upload, userId: USER })).toBe(true)
  })

  it('returns the same reference on a retry after the source file is gone', async () => {
    const { uploads, entries, calls, store } = setup({
      '/work/a.pdf': { bytes: new Uint8Array([1, 2]) },
    })

    const first = await one({ uploads, path: '/work/a.pdf', key: 'call-1.0' })
    delete entries['/work/a.pdf']
    const second = await one({ uploads, path: '/work/a.pdf', key: 'call-1.0' })

    expect(second).toEqual(first)
    expect(first.uploadId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-/)
    expect(calls.stat).toEqual(['/work/a.pdf'])
    expect(calls.put).toHaveLength(1)
    expect(store.presigned).toHaveLength(1)
  })

  it('gives each step key and each position its own upload', async () => {
    const { uploads } = setup({
      '/work/a.pdf': { bytes: new Uint8Array([1]) },
      '/work/b.txt': { bytes: new Uint8Array([2]) },
    })

    const first = await one({ uploads, path: '/work/a.pdf', key: 'call-1.0' })
    const sameKeyOtherFile = await one({ uploads, path: '/work/b.txt', key: 'call-1.0' })
    const otherKey = await one({ uploads, path: '/work/a.pdf', key: 'call-1.1' })

    expect(new Set([first.uploadId, sameKeyOtherFile.uploadId, otherKey.uploadId]).size).toBe(3)
  })

  it('gives every send without a key a fresh upload', async () => {
    const { uploads, store } = setup({ '/work/a.pdf': { bytes: new Uint8Array([1]) } })

    const first = await one({ uploads, path: '/work/a.pdf' })
    const second = await one({ uploads, path: '/work/a.pdf' })

    expect(first.uploadId).not.toBe(second.uploadId)
    expect(store.contents.size).toBe(2)
  })

  it('keeps the order of the paths', async () => {
    const { uploads } = setup({
      '/work/a.png': { bytes: new Uint8Array([1]) },
      '/work/b.png': { bytes: new Uint8Array([2]) },
      '/work/c.png': { bytes: new Uint8Array([3]) },
    })

    const sent = await uploads({ paths: ['/work/c.png', '/work/a.png', '/work/b.png'] })

    expect(sent.map((upload) => upload.name)).toEqual(['c.png', 'a.png', 'b.png'])
  })

  it('refuses more files than a message may carry, and stores none', async () => {
    const paths = Array.from(
      { length: MAX_MESSAGE_UPLOADS + 1 },
      (_, index) => `/work/${index}.txt`,
    )
    const entries = Object.fromEntries(paths.map((path) => [path, { bytes: new Uint8Array([1]) }]))
    const { uploads, store, calls } = setup(entries)

    expect(await failureOf(uploads({ paths }))).toBe(EMessageFileUploadFailure.TooManyFiles)
    expect(store.contents.size).toBe(0)
    expect(calls.stat).toEqual([])
  })

  it('refuses a file over the byte limit without presigning or sending it', async () => {
    const { uploads, store, calls } = setup({
      '/work/huge.bin': { bytes: new Uint8Array([1]), size: MAX_UPLOAD_BYTES + 1 },
    })

    expect(await failureOf(uploads({ paths: ['/work/huge.bin'] }))).toBe(
      EMessageFileUploadFailure.TooLarge,
    )
    expect(calls.put).toEqual([])
    expect(store.presigned).toEqual([])
    expect(store.contents.size).toBe(0)
  })

  it('refuses a missing file with its path', async () => {
    const { uploads } = setup()

    const error = await uploads({ paths: ['/work/gone.png'] }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(MessageFileUploadError)
    expect((error as MessageFileUploadError).failure).toBe(EMessageFileUploadFailure.Unreadable)
    expect((error as Error).message).toContain('/work/gone.png')
  })

  it('refuses a directory', async () => {
    const { uploads, store } = setup({ '/work/dir': { isFile: false } })

    expect(await failureOf(uploads({ paths: ['/work/dir'] }))).toBe(
      EMessageFileUploadFailure.NotAFile,
    )
    expect(store.presigned).toEqual([])
  })

  it('refuses a path whose name is not a plain file name', async () => {
    const { uploads, store } = setup({ '/work/..': { bytes: new Uint8Array([1]) } })

    expect(await failureOf(uploads({ paths: ['/work/..'] }))).toBe(
      EMessageFileUploadFailure.UnsafeName,
    )
    expect(store.presigned).toEqual([])
  })

  it('refuses file sends clearly when the host has no media store', async () => {
    const uploads = messageFileUploadsOf({
      userId: USER,
      files: {
        stat: async () => Promise.reject(new Error('unused')),
        putFile: async () => Promise.reject(new Error('unused')),
      },
      store: null,
    })

    expect(await failureOf(uploads({ paths: ['/work/a.png'] }))).toBe(
      EMessageFileUploadFailure.NoStore,
    )
  })

  it('reports a store failure instead of a reference', async () => {
    const { uploads } = setup({ '/work/a.png': { bytes: new Uint8Array([1]) } }, new BrokenStore())

    expect(await uploads({ paths: ['/work/a.png'] }).catch((error: Error) => error.message)).toBe(
      'store down',
    )
  })

  it('reports a sandbox put failure instead of a reference', async () => {
    const bytes = new Uint8Array([1])
    const store = new RecordingStore()
    const uploads = messageFileUploadsOf({
      userId: USER,
      files: {
        stat: async () => ({
          size: bytes.byteLength,
          mode: 0o644,
          mtimeMs: 0,
          isFile: () => true,
          isDirectory: () => false,
        }),
        putFile: async () => Promise.reject(new Error('fetching failed with status 403')),
      },
      store,
    })

    expect(await uploads({ paths: ['/work/a.png'] }).catch((error: Error) => error.message)).toBe(
      'fetching failed with status 403',
    )
    expect(store.contents.size).toBe(0)
  })
})
