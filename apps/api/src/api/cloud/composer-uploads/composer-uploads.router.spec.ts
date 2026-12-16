import { db } from '@dltech/atlas-db'
import type { INestApplication } from '@nestjs/common'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  composerUploadPresignReplySchema,
  type ComposerUploadPreviewReply,
} from '@dltech/atlas-wire'
import { LIVE_OP_MAX_BYTES } from '@dltech/atlas-protocol'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { buildSessionTrpcApp, dataOf, trpcMutation, trpcQuery } from '../session-trpc-test-app'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { ComposerUploadBlobStore } from './composer-upload-blob-store'
import { FakeComposerUploadBlobStore } from './composer-uploads.fakes'
import { ComposerUploadsRouter } from './composer-uploads.router'
import { ComposerUploadsService } from './composer-uploads.service'

describe('ComposerUploadsRouter', () => {
  useTestDatabase()
  let app: INestApplication
  const blobs = new FakeComposerUploadBlobStore()
  const call = (path: string, token: string | undefined, input?: unknown) =>
    trpcMutation({ app, path: `composerUploads.${path}`, token, input })
  const ask = (path: string, token: string | undefined, input?: unknown) =>
    trpcQuery({ app, path: `composerUploads.${path}`, token, input })

  beforeEach(async () => {
    await seedSessionUsers()
    blobs.reset()
    app = await buildSessionTrpcApp({
      providers: [
        ComposerUploadsRouter,
        ComposerUploadsService,
        { provide: ComposerUploadBlobStore, useValue: blobs },
      ],
    })
  })

  afterEach(() => app.close())

  describe('presign', () => {
    it('issues a user-prefixed pathname and a safe name', async () => {
      const res = await call('presign', 'session-a', {
        name: '../../etc/pass wd.txt',
        size: 12,
        mediaType: 'text/plain',
      }).expect(200)

      const reply = composerUploadPresignReplySchema.parse(dataOf(res.body))
      expect(reply.upload.name).toBe('pass wd.txt')
      expect(reply.upload.pathname).toBe(
        `composer-uploads/user-a/${reply.upload.uploadId}/pass wd.txt`,
      )
      expect(reply.upload).toMatchObject({ size: 12, mediaType: 'text/plain' })
      expect(blobs.presigned).toHaveLength(1)
    })

    it('keeps a non-ascii name for display and stores it under an ascii pathname', async () => {
      const res = await call('presign', 'session-a', {
        name: 'Отчёт café 😀.png',
        size: 12,
        mediaType: 'image/png',
      }).expect(200)

      const reply = composerUploadPresignReplySchema.parse(dataOf(res.body))
      expect(reply.upload.name).toBe('Отчёт café 😀.png')
      expect(reply.upload.pathname).toBe(
        `composer-uploads/user-a/${reply.upload.uploadId}/_____ caf_ _.png`,
      )
      expect(blobs.presigned[0]?.pathname).toBe(reply.upload.pathname)
    })

    it('signs a single put for a small file, at the previous allowance', async () => {
      const res = await call('presign', 'session-a', {
        name: 'small.bin',
        size: 12,
        mediaType: 'application/octet-stream',
      }).expect(200)

      const reply = composerUploadPresignReplySchema.parse(dataOf(res.body))
      expect(reply.uploadUrl).toBe(`https://blob.test/put/${reply.upload.pathname}`)
      expect(blobs.presigned[0]).toEqual({
        pathname: reply.upload.pathname,
        maximumSizeInBytes: 100 * 1024 * 1024,
        multipart: false,
      })
    })

    it('signs a multipart upload above the cap, with the exact declared size', async () => {
      const size = 100 * 1024 * 1024 + 1
      const res = await call('presign', 'session-a', {
        name: 'big.bin',
        size,
        mediaType: 'application/octet-stream',
      }).expect(200)

      const reply = composerUploadPresignReplySchema.parse(dataOf(res.body))
      expect(reply.upload.size).toBe(size)
      expect(reply.uploadUrl).toBe(`https://blob.test/put/${reply.upload.pathname}/mpu`)
      expect(blobs.presigned[0]).toEqual({
        pathname: reply.upload.pathname,
        maximumSizeInBytes: size,
        multipart: true,
      })
    })

    it('signs a file over two gibibytes without reading its size', async () => {
      const res = await call('presign', 'session-a', {
        name: 'huge.bin',
        size: 2 ** 31 + 1,
        mediaType: 'application/octet-stream',
      }).expect(200)

      const reply = composerUploadPresignReplySchema.parse(dataOf(res.body))
      expect(reply.upload.size).toBe(2 ** 31 + 1)
      expect(blobs.presigned[0]?.multipart).toBe(true)
    })

    it('refuses an anonymous caller', async () => {
      await call('presign', undefined, { name: 'a.bin', size: 1, mediaType: '' }).expect(401)
      expect(blobs.presigned).toHaveLength(0)
    })
  })

  describe('discard', () => {
    const PATHNAME = 'composer-uploads/user-a/x/f.txt'

    const seedDraft = async (args: { userId: string; pathname: string }) =>
      db.orm.public.SessionDraft.create({
        userId: args.userId,
        scopeKey: 'new',
        text: 'see the file',
        attachments: JSON.stringify([{ pathname: args.pathname }]),
        updatedAt: new Date(),
      })

    it('keeps a blob a composer draft references', async () => {
      await seedDraft({ userId: 'user-a', pathname: PATHNAME })
      await call('discard', 'session-a', { pathname: PATHNAME }).expect(200)
      expect(blobs.deleted).toEqual([])
    })

    it('deletes a blob only another user draft mentions', async () => {
      await seedDraft({ userId: 'user-b', pathname: PATHNAME })
      await call('discard', 'session-a', { pathname: PATHNAME }).expect(200)
      expect(blobs.deleted).toEqual([PATHNAME])
    })

    it('deletes the caller own blob', async () => {
      await call('discard', 'session-a', {
        pathname: 'composer-uploads/user-a/x/f.txt',
      }).expect(200)
      expect(blobs.deleted).toEqual(['composer-uploads/user-a/x/f.txt'])
    })

    it('refuses another user pathname', async () => {
      await call('discard', 'session-a', {
        pathname: 'composer-uploads/user-b/x/f.txt',
      }).expect(400)
      expect(blobs.deleted).toEqual([])
    })
  })

  describe('download', () => {
    const pathname = 'composer-uploads/user-a/x/f.txt'

    it('returns a signed url for an owned thread', async () => {
      blobs.uploaded.set(pathname, { size: 7, uploadedAt: new Date() })
      const res = await call('download', 'session-a', {
        threadId: 'thread-a',
        pathname,
      }).expect(200)
      expect(dataOf(res.body)).toEqual({
        found: true,
        downloadUrl: `https://blob.test/get/${pathname}?sig=1`,
        size: 7,
      })
    })

    it('answers found:false for a missing blob', async () => {
      const res = await call('download', 'session-a', {
        threadId: 'thread-a',
        pathname,
      }).expect(200)
      expect(dataOf(res.body)).toEqual({ found: false })
    })

    it('refuses another user pathname on an owned thread', async () => {
      await call('download', 'session-a', {
        threadId: 'thread-a',
        pathname: 'composer-uploads/user-b/x/f.txt',
      }).expect(400)
    })

    it('forces a download when asked', async () => {
      blobs.uploaded.set(pathname, { size: 7, uploadedAt: new Date() })
      const res = await call('download', 'session-a', {
        threadId: 'thread-a',
        pathname,
        forceDownload: true,
      }).expect(200)
      expect(dataOf(res.body)).toEqual({
        found: true,
        downloadUrl: `https://blob.test/get/${pathname}?sig=1&download=1`,
        size: 7,
      })
    })
  })

  describe('preview', () => {
    const uploadId = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'
    const pathname = `composer-uploads/user-a/${uploadId}/notes.md`
    const preview = (args: { uploadId?: string; name?: string }) =>
      ask('preview', 'session-a', { uploadId, name: 'notes.md', ...args })

    it('returns the text of an owned upload', async () => {
      blobs.uploaded.set(pathname, { size: 12, uploadedAt: new Date() })
      blobs.readable.set(pathname, new TextEncoder().encode('hello world!'))
      const res = await preview({}).expect(200)
      expect(dataOf(res.body)).toEqual({
        file: {
          type: 'text',
          path: 'notes.md',
          content: 'hello world!',
          truncated: false,
          bytes: 12,
        },
        pathname,
      })
    })

    it('caps the text it reads and reports the real size', async () => {
      const size = LIVE_OP_MAX_BYTES + 10
      blobs.uploaded.set(pathname, { size, uploadedAt: new Date() })
      blobs.readable.set(pathname, new Uint8Array(LIVE_OP_MAX_BYTES).fill(0x61))
      const res = await preview({}).expect(200)
      const reply = dataOf(res.body) as ComposerUploadPreviewReply
      expect(reply.file).toMatchObject({ type: 'text', truncated: true, bytes: size })
    })

    it('hands back a media upload as a signed reference without reading it', async () => {
      const imageName = 'shot.png'
      const imagePath = `composer-uploads/user-a/${uploadId}/${imageName}`
      blobs.uploaded.set(imagePath, { size: 4096, uploadedAt: new Date() })
      const res = await preview({ name: imageName }).expect(200)
      expect(dataOf(res.body)).toEqual({
        file: {
          type: 'image',
          path: imageName,
          mime: 'image/png',
          bytes: 4096,
          url: `https://blob.test/get/${imagePath}?sig=1`,
          downloadUrl: `https://blob.test/get/${imagePath}?sig=1&download=1`,
        },
        pathname: imagePath,
      })
    })

    it('treats an unknown extension with a NUL byte as a binary reference', async () => {
      const binName = 'archive.xyz'
      const binPath = `composer-uploads/user-a/${uploadId}/${binName}`
      blobs.uploaded.set(binPath, { size: 3, uploadedAt: new Date() })
      blobs.readable.set(binPath, new Uint8Array([0x41, 0x00, 0x42]))
      const res = await preview({ name: binName }).expect(200)
      expect(dataOf(res.body)).toMatchObject({
        file: { type: 'binary', mime: 'application/octet-stream', bytes: 3 },
      })
    })

    it('returns an empty text file for a zero byte upload', async () => {
      blobs.uploaded.set(pathname, { size: 0, uploadedAt: new Date() })
      const res = await preview({}).expect(200)
      expect(dataOf(res.body)).toEqual({
        file: { type: 'text', path: 'notes.md', content: '', truncated: false, bytes: 0 },
        pathname,
      })
    })

    it('answers not found for a missing upload', async () => {
      await preview({}).expect(404)
    })

    it('refuses an upload id that is not a uuid', async () => {
      await preview({ uploadId: 'not-a-uuid' }).expect(400)
    })

    it('refuses a name that is not a plain file name', async () => {
      await preview({ name: '../etc/passwd' }).expect(400)
    })

    it('refuses an anonymous caller', async () => {
      await ask('preview', undefined, { uploadId, name: 'notes.md' }).expect(401)
    })
  })
})
