import { afterAll, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  EAttachmentStore,
  ECaptureKind,
  MAX_INLINE_BYTES,
  toThreadId,
  type FileStat,
  type MediaRef,
  type SourceCapture,
} from '@dltech/atlas-core'

import { DiskMediaStore, freshMediaRootOf } from '../../testing/disk-media-store'
import { imageSourceReaderOf } from '../image-source'
import { pictureStoreOf } from '../picture-store'
import { capturedAttachmentsOf } from '../captured-attachments'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const USER = 'user-1'
const ROOT = freshMediaRootOf({ root: mkdtempSync(join(tmpdir(), 'atlas-captures-')) })
const spare = mkdtempSync(join(tmpdir(), 'atlas-captures-source-'))

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  rmSync(spare, { recursive: true, force: true })
})

const refOf = (args: { kind: ECaptureKind; destination: string; path: string }): SourceCapture => ({
  ordinal: 0,
  ...args,
})

const urlRefOf = (args: { destination: string; url: string }): SourceCapture => ({
  ordinal: 0,
  kind: ECaptureKind.Image,
  ...args,
})

type Files = Map<string, Uint8Array>

const portOf = (files: Files) => {
  const reads: string[] = []
  const puts: string[] = []
  return {
    reads,
    puts,
    port: {
      stat: async ({ path }: { path: string }): Promise<FileStat> => {
        const bytes = files.get(path)
        return {
          size: bytes?.byteLength ?? 0,
          mode: 0o644,
          mtimeMs: 0,
          isFile: () => bytes !== undefined,
          isDirectory: () => bytes === undefined,
        }
      },
      readBytes: async ({ path }: { path: string }): Promise<Uint8Array> => {
        reads.push(path)
        const bytes = files.get(path)
        if (bytes === undefined) throw new Error(`no ${path}`)
        return bytes
      },
      putFile: async ({ url, path }: { path: string; url: string; size: number }) => {
        puts.push(path)
        const bytes = files.get(path) ?? new Uint8Array()
        await fetch(url, { method: 'PUT', body: bytes })
        return { size: bytes.byteLength, sha256: '' }
      },
    },
  }
}

const registryOf = () => {
  const rows = new Map<string, MediaRef>()
  return {
    rows,
    find: async ({ hash }: { userId: string; hash: string }) => rows.get(hash),
    insertIfAbsent: async (args: { userId: string; media: MediaRef }) => {
      rows.set(args.media.hash, args.media)
    },
  }
}

const captureOf = (args: { files: Files; variables?: Record<string, string> }) => {
  const store = new DiskMediaStore({ root: ROOT })
  const registry = registryOf()
  const pictures = pictureStoreOf({
    store,
    registry,
    userId: USER,
    readImage: imageSourceReaderOf({ limitBytes: MAX_INLINE_BYTES }),
  })
  const wired = portOf(args.files)
  const capture = capturedAttachmentsOf({
    userId: USER,
    files: wired.port,
    mediaStore: store,
    pictures,
    pathsOf: () => ({ baseDirectory: spare, variables: args.variables ?? {} }),
  })
  return { capture, store, registry, ...wired }
}

describe('capturedAttachmentsOf', () => {
  it('stores an image as a media attachment', async () => {
    const path = join(spare, 'shot.png')
    const { capture, reads } = captureOf({ files: new Map([[path, PNG]]) })
    const [attachment] = await capture.capture({
      refs: [refOf({ kind: ECaptureKind.Image, destination: './shot.png', path })],
      key: 'thread-1:1',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })

    expect(reads).toEqual([path])
    expect(attachment?.content.store).toBe(EAttachmentStore.Media)
    expect(attachment?.source).toBe('./shot.png')
    expect(attachment?.mediaType).toBe('image/png')
    expect(attachment?.reference).toBe(true)
  })

  it('does not read an image it will refuse for size', async () => {
    const path = join(spare, 'huge.png')
    const reads: string[] = []
    const store = new DiskMediaStore({ root: ROOT })
    const capture = capturedAttachmentsOf({
      userId: USER,
      files: {
        stat: async (): Promise<FileStat> => ({
          size: MAX_INLINE_BYTES + 1,
          mode: 0o644,
          mtimeMs: 0,
          isFile: () => true,
          isDirectory: () => false,
        }),
        readBytes: async ({ path: read }) => {
          reads.push(read)
          return PNG
        },
        putFile: async () => ({ size: 0, sha256: '' }),
      },
      mediaStore: store,
      pictures: pictureStoreOf({ store, registry: registryOf(), userId: USER }),
      pathsOf: () => ({ baseDirectory: spare, variables: {} }),
    })
    const attachments = await capture.capture({
      refs: [refOf({ kind: ECaptureKind.Image, destination: 'huge.png', path })],
      key: 'k',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })
    expect(reads).toEqual([])
    expect(attachments).toEqual([])
  })

  it('stores a video shown as a Markdown image as an upload, past the picture size limit', async () => {
    const path = join(spare, 'demo.mov')
    const { capture, reads, puts } = captureOf({
      files: new Map([[path, new Uint8Array(MAX_INLINE_BYTES + 1)]]),
    })
    const [attachment] = await capture.capture({
      refs: [refOf({ kind: ECaptureKind.Image, destination: './demo.mov', path })],
      key: 'thread-1:video',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })

    expect(attachment).toMatchObject({
      name: 'demo.mov',
      mediaType: 'video/quicktime',
      source: './demo.mov',
      reference: true,
      content: { store: EAttachmentStore.Upload },
    })
    expect(puts).toEqual([path])
    expect(reads).toEqual([])
  })

  it('stores a file as a stable upload attachment', async () => {
    const path = join(spare, 'report.md')
    const files: Files = new Map([[path, Buffer.from('# report')]])
    const { capture, puts } = captureOf({ files })
    const ref = refOf({ kind: ECaptureKind.File, destination: 'report.md', path })
    const first = await capture.capture({
      refs: [ref],
      key: 'thread-1:2',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })
    const second = await capture.capture({
      refs: [ref],
      key: 'thread-1:2',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })

    expect(first[0]?.content.store).toBe(EAttachmentStore.Upload)
    const content = first[0]?.content
    const uploadId = content?.store === EAttachmentStore.Upload ? content.uploadId : undefined
    expect(uploadId).toBeString()
    expect(first[0]?.id).toBe(uploadId)
    expect(second[0]?.content).toEqual(first[0]?.content)
    expect(puts).toEqual([path])
  })

  it('stores a data image without reading the filesystem', async () => {
    const { capture, reads, registry } = captureOf({ files: new Map() })
    const url = `data:image/png;base64,${PNG.toString('base64')}`
    const [attachment] = await capture.capture({
      refs: [urlRefOf({ destination: url, url })],
      key: 'thread-1:3',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })

    expect(reads).toEqual([])
    expect(attachment?.content.store).toBe(EAttachmentStore.Media)
    expect(attachment?.source).toBe(url)
    expect(registry.rows.size).toBe(1)
  })

  it('does not store a picture after the capture is aborted', async () => {
    const path = join(spare, 'shot.png')
    const store = new DiskMediaStore({ root: ROOT })
    const registry = registryOf()
    const controller = new AbortController()
    const capture = capturedAttachmentsOf({
      userId: USER,
      files: {
        stat: async (): Promise<FileStat> => ({
          size: PNG.byteLength,
          mode: 0o644,
          mtimeMs: 0,
          isFile: () => true,
          isDirectory: () => false,
        }),
        readBytes: async () => {
          controller.abort()
          return PNG
        },
        putFile: async () => ({ size: 0, sha256: '' }),
      },
      mediaStore: store,
      pictures: pictureStoreOf({ store, registry, userId: USER }),
      pathsOf: () => ({ baseDirectory: spare, variables: {} }),
    })

    const attachments = await capture.capture({
      refs: [refOf({ kind: ECaptureKind.Image, destination: 'shot.png', path })],
      key: 'k',
      threadId: toThreadId('thread-1'),
      signal: controller.signal,
    })

    expect(attachments).toEqual([])
    expect(registry.rows.size).toBe(0)
  })

  it('skips a file that is not there', async () => {
    const { capture } = captureOf({ files: new Map() })
    const attachments = await capture.capture({
      refs: [
        refOf({ kind: ECaptureKind.File, destination: 'gone.md', path: join(spare, 'gone.md') }),
      ],
      key: 'k',
      threadId: toThreadId('thread-1'),
      signal: new AbortController().signal,
    })
    expect(attachments).toEqual([])
  })
})
