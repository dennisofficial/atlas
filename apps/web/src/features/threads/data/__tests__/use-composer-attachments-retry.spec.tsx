import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import * as realSonner from 'sonner'

import { EPromptAttachmentStatus } from '@dltech/atlas-ui/ai/prompt-input'

import { uploadFailedNotice } from '@dltech/atlas-client/session'
import { RETRY_FAILED_FILES } from '../composer-attachments'
import * as realUploads from '../composer-uploads-api'
import * as realEncode from '../image-encode'

const realSonnerExports = { ...realSonner }

type Put = {
  file: File
  progress: (fraction: number) => void
  succeed: () => void
  fail: () => void
}

const puts: Put[] = []
const encoded: File[] = []
const shownErrors: string[] = []

const deferred = () => Promise.withResolvers<void>()

mock.module('sonner', () => ({
  toast: Object.assign(() => undefined, { error: (title: string) => shownErrors.push(title) }),
}))

mock.module('../image-encode', () => ({
  ...realEncode,
  encodeImage: async (args: { file: File }) => {
    encoded.push(args.file)
    return { path: 'shot.png', mediaType: 'image/png', data: 'QUJD' }
  },
}))

mock.module('../composer-uploads-api', () => ({
  ...realUploads,
  discardUpload: async () => undefined,
  presignUpload: async (file: File) => ({
    uploadUrl: `https://blob.test/${file.name}`,
    validUntil: Date.now() + 900_000,
    upload: {
      uploadId: 'upload-composer',
      pathname: `composer-uploads/u/upload-composer/${file.name}`,
      name: file.name,
      size: file.size,
      mediaType: file.type === '' ? 'application/octet-stream' : file.type,
    },
  }),
  putFile: (args: { file: File; onProgress: (fraction: number) => void }) => {
    const upload = deferred()
    const fail = () => upload.reject(new Error('the upload failed'))
    puts.push({
      file: args.file,
      progress: args.onProgress,
      succeed: () => upload.resolve(),
      fail,
    })
    return { done: upload.promise, abort: fail }
  },
}))

const { useComposerAttachments } = await import('../use-composer-attachments')

type ComposerApi = ReturnType<typeof useComposerAttachments>

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('sonner', () => realSonnerExports)
  mock.module('../composer-uploads-api', () => realUploads)
  mock.module('../image-encode', () => realEncode)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  puts.length = 0
  encoded.length = 0
  shownErrors.length = 0
})

const shot = () => new File(['QUJD'], 'shot.png', { type: 'image/png' })

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const mount = async (): Promise<() => ComposerApi> => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const instance = createRoot(host)
  let latest: ComposerApi | undefined

  function Probe() {
    latest = useComposerAttachments()
    return <p>{latest.composerProps.attachments.length}</p>
  }

  await act(async () => instance.render(<Probe />))
  root = instance
  container = host

  return () => {
    if (latest === undefined) throw new Error('the probe never rendered')
    return latest
  }
}

const attachAndFail = async (api: () => ComposerApi): Promise<string> => {
  await act(async () => {
    api().attach([shot()])
    await settle()
    puts[0]?.fail()
    await settle()
  })
  return api().composerProps.attachments[0]?.id ?? ''
}

describe('useComposerAttachments retry', () => {
  it('restarts the retained file and keeps one chip with its preview', async () => {
    const api = await mount()
    const file = shot()
    await act(async () => {
      api().attach([file])
      await settle()
    })
    const [first] = api().composerProps.attachments
    expect(puts).toHaveLength(1)
    expect(encoded).toHaveLength(1)

    await act(async () => {
      puts[0]?.fail()
      await settle()
    })
    expect(api().composerProps.attachments[0]?.status).toBe(EPromptAttachmentStatus.Failed)
    expect(shownErrors).toEqual([uploadFailedNotice('shot.png')])
    expect(api().checkSendable()).toBe(false)
    expect(shownErrors).toContain(RETRY_FAILED_FILES)

    await act(async () => {
      api().retry(first?.id ?? '')
      await settle()
    })
    const retried = api().composerProps.attachments[0]
    expect(retried?.id).toBe(first?.id)
    expect(retried?.status).toBe(EPromptAttachmentStatus.Uploading)
    expect(retried?.progress).toBe(0)
    expect(retried?.previewUrl).toBe(first?.previewUrl)
    expect(api().composerProps.attachments).toHaveLength(1)
    expect(puts).toHaveLength(2)
    expect(puts[1]?.file).toBe(puts[0]?.file)
    expect(encoded).toHaveLength(1)

    await act(async () => {
      puts[1]?.progress(0.5)
    })
    expect(api().composerProps.attachments[0]?.progress).toBe(0.5)

    await act(async () => {
      puts[1]?.succeed()
      await settle()
    })
    expect(api().composerProps.attachments).toHaveLength(1)
    expect(api().composerProps.attachments[0]).toMatchObject({
      id: first?.id,
      status: EPromptAttachmentStatus.Ready,
      progress: 1,
      previewUrl: first?.previewUrl,
    })
    expect(api().checkSendable()).toBe(true)
  })

  it('ignores a second retry while the restart is in flight', async () => {
    const api = await mount()
    const id = await attachAndFail(api)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(puts).toHaveLength(2)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(puts).toHaveLength(2)
  })

  it('keeps a second failure retryable', async () => {
    const api = await mount()
    const id = await attachAndFail(api)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    await act(async () => {
      puts[1]?.fail()
      await settle()
    })
    expect(api().composerProps.attachments[0]?.status).toBe(EPromptAttachmentStatus.Failed)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(puts).toHaveLength(3)
  })

  it('stops retrying once the failed chip is removed', async () => {
    const api = await mount()
    const id = await attachAndFail(api)

    await act(async () => {
      api().remove(id)
      await settle()
    })
    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(api().composerProps.attachments).toEqual([])
    expect(puts).toHaveLength(1)
  })

  it('stops retrying once the composer is cleared', async () => {
    const api = await mount()
    const id = await attachAndFail(api)

    await act(async () => {
      api().clear()
      await settle()
    })
    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(api().composerProps.attachments).toEqual([])
    expect(puts).toHaveLength(1)
  })

  it('cannot retry a ready chip or a restored one', async () => {
    const api = await mount()
    await act(async () => {
      api().attach([shot()])
      await settle()
    })
    await act(async () => {
      puts[0]?.succeed()
      await settle()
    })
    const ready = api().composerProps.attachments[0]
    expect(ready?.status).toBe(EPromptAttachmentStatus.Ready)

    await act(async () => {
      api().restore({
        uploads: [
          {
            uploadId: 'upload-restored',
            pathname: 'composer-uploads/u/upload-restored/old.pdf',
            name: 'old.pdf',
            size: 3,
            mediaType: 'application/pdf',
          },
        ],
        images: [],
      })
      await settle()
    })
    const restored = api().composerProps.attachments[1]
    expect(restored?.status).toBe(EPromptAttachmentStatus.Ready)

    await act(async () => {
      api().retry(ready?.id ?? '')
      api().retry(restored?.id ?? '')
      api().retry('nobody')
      await settle()
    })
    expect(puts).toHaveLength(1)
    expect(api().composerProps.attachments).toHaveLength(2)
  })
})
