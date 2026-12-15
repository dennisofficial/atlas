import { expect, it } from 'bun:test'
import { createHash, randomUUID } from 'node:crypto'

import { MultipartUpload } from '@dltech/atlas-client/session'
import { EUploadState, toThreadId } from '@dltech/atlas-core'
import {
  DaemonFileSystemPort,
  RemoteCalls,
  systemTimers,
  webSocketConnector,
} from '@dltech/atlas-host'
import { VercelMediaStore } from '@dltech/atlas-media'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'
import { daemonToken } from '@dltech/atlas-protocol/engine'

import { EnvService } from '../src/_core/config/env/env.service'
import { startDaemon } from '../src/agent/testing/rig-daemon'
import { SandboxSaidUploads } from '../src/agent/uploads/sandbox-said-uploads'
import { ComposerUploadsService } from '../src/api/cloud/composer-uploads/composer-uploads.service'
import { VercelComposerUploadBlobStore } from '../src/api/cloud/composer-uploads/vercel-composer-upload-blob-store'
import { attachedUploads } from '../src/api/platform/sessions/upload-attachments'

const token = process.env.BLOB_READ_WRITE_TOKEN
const live = process.env.ATLAS_LIVE_BLOB === '1' && token !== undefined

it.skipIf(!live)(
  'places a private multipart attachment over 100 MiB in the daemon with the original bytes',
  async () => {
    const userId = `probe-${randomUUID()}`
    const env = new EnvService({ BLOB_READ_WRITE_TOKEN: token })
    const blobs = new VercelComposerUploadBlobStore(env)
    const service = new ComposerUploadsService(blobs)
    const reply = await service.presign({
      userId,
      name: 'Snapshot café.zip',
      size: 100 * 1024 * 1024 + 1,
      mediaType: 'application/zip',
    })
    const { upload } = reply
    const expected = createHash('sha256')
    const transfer = new MultipartUpload({
      reply,
      read: async ({ start, end }) => {
        const bytes = new Uint8Array(end - start).fill(start % 251)
        expected.update(bytes)
        return bytes
      },
      onProgress: () => {},
    })
    try {
      await transfer.start().done
      const uploads = await attachedUploads({
        store: new VercelMediaStore({ token: token ?? '' }),
        userId,
        uploads: [upload],
      })
      expect(uploads).toEqual([upload])
      const sessionId = 'multipart-session'
      const secret = randomUUID()
      const daemon = await startDaemon({ sandboxSessionId: sessionId, secret })
      const calls = new RemoteCalls({
        sessionId,
        token: daemonToken({ secret, sandboxName: sandboxNameOf(sessionId) }),
        connector: async () => webSocketConnector({ url: daemon.url }),
        timers: systemTimers,
        onFenced: () => {},
      })
      try {
        calls.open({ epoch: 1 })
        await calls.ready()
        const placed = await new SandboxSaidUploads({
          userId,
          home: daemon.home,
          files: new DaemonFileSystemPort({ calls }),
          blobs: {
            ready: async () => {},
            urlOf: async (pathname) => (await blobs.presignDownload({ pathname })).downloadUrl,
            sizeOf: async (pathname) => (await blobs.head({ pathname }))?.size ?? null,
          },
        }).place({ threadId: toThreadId('t'), uploads })
        const path = `${daemon.home}/uploads/${upload.uploadId}/${upload.name}`
        expect(placed.get(upload.uploadId)).toEqual({ state: EUploadState.Ready, path })
        const actual = createHash('sha256')
        for await (const chunk of Bun.file(path).stream()) actual.update(chunk)
        expect(actual.digest('hex')).toBe(expected.digest('hex'))
      } finally {
        calls.close()
        await daemon.stop()
      }
    } finally {
      await blobs.delete({ pathnames: [upload.pathname] })
    }
  },
  120_000,
)
