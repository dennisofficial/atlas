import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import * as realSonner from 'sonner'

import { SINGLE_PUT_BYTES } from '@dltech/atlas-core'
import { EPromptAttachmentStatus } from '@dltech/atlas-ui/ai/prompt-input'

import * as realEncode from '../image-encode'

const realSonnerExports = { ...realSonner }

type Part = {
  progress: (fraction: number) => void
  succeed: () => void
  fail: () => void
  abort: () => void
  aborted: boolean
}

const encoded: File[] = []
const shownErrors: string[] = []
const presigned: File[] = []
const multiparts: FakeMultipartUpload[] = []

const deferred = () => Promise.withResolvers<void>()

const abortError = () => new Error('the upload was cancelled')

class FakeMultipartUpload {
  reply: {
    upload: { uploadId: string; pathname: string; name: string; size: number; mediaType: string }
  }
  expired = false
  starts: Part[] = []

  private readonly onProgress: (fraction: number) => void

  constructor(args: {
    reply: FakeMultipartUpload['reply']
    onProgress: (fraction: number) => void
  }) {
    this.reply = args.reply
    this.onProgress = args.onProgress
    multiparts.push(this)
  }

  start() {
    const run = deferred()
    const part: Part = {
      progress: this.onProgress,
      succeed: () => run.resolve(),
      fail: () => run.reject(abortError()),
      aborted: false,
      abort: () => {
        part.aborted = true
        run.reject(abortError())
      },
    }
    this.starts.push(part)
    return { done: run.promise, abort: part.abort }
  }
}

const large = (name: string, type: string): File => {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: SINGLE_PUT_BYTES + 1 })
  return file
}

const preset = (file: File) => {
  presigned.push(file)
  return {
    uploadUrl: `https://blob.test/${file.name}`,
    validUntil: Date.now() + 900_000,
    upload: {
      uploadId: 'upload-composer',
      pathname: `composer-uploads/u/upload-composer/${file.name}`,
      name: file.name,
      size: file.size,
      mediaType: file.type === '' ? 'application/octet-stream' : file.type,
    },
  }
}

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
  createMultipart: (args: {
    reply: FakeMultipartUpload['reply']
    onProgress: (fraction: number) => void
  }) => new FakeMultipartUpload(args),
  discardUpload: async () => undefined,
  presignUpload: async (file: File) => preset(file),
  putFile: () => {
    throw new Error('a large upload should never use the single put')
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
  mock.module('../image-encode', () => realEncode)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  encoded.length = 0
  shownErrors.length = 0
  presigned.length = 0
  multiparts.length = 0
})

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

const attachLarge = async (api: () => ComposerApi, file: File): Promise<string> => {
  await act(async () => {
    api().attach([file])
    await settle()
  })
  return api().composerProps.attachments[0]?.id ?? ''
}

describe('useComposerAttachments multipart', () => {
  it('uploads a large file through parts and reports their progress', async () => {
    const api = await mount()
    const file = large('huge.bin', '')
    await attachLarge(api, file)

    expect(presigned).toEqual([file])
    expect(multiparts).toHaveLength(1)
    expect(multiparts[0]?.starts).toHaveLength(1)

    await act(async () => {
      multiparts[0]?.starts[0]?.progress(0.4)
    })
    expect(api().composerProps.attachments[0]?.progress).toBe(0.4)

    await act(async () => {
      multiparts[0]?.starts[0]?.succeed()
      await settle()
    })
    expect(api().composerProps.attachments[0]?.status).toBe(EPromptAttachmentStatus.Ready)
    expect(api().uploads).toEqual([
      expect.objectContaining({ uploadId: 'upload-composer', name: 'huge.bin' }),
    ])
  })

  it('restarts the same instance on retry without presigning again', async () => {
    const api = await mount()
    const id = await attachLarge(api, large('huge.bin', ''))

    await act(async () => {
      multiparts[0]?.starts[0]?.fail()
      await settle()
    })
    expect(api().composerProps.attachments[0]?.status).toBe(EPromptAttachmentStatus.Failed)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(presigned).toHaveLength(1)
    expect(multiparts).toHaveLength(1)
    expect(multiparts[0]?.starts).toHaveLength(2)

    await act(async () => {
      multiparts[0]?.starts[1]?.progress(0.6)
    })
    expect(api().composerProps.attachments[0]?.progress).toBe(0.6)

    await act(async () => {
      multiparts[0]?.starts[1]?.succeed()
      await settle()
    })
    expect(api().composerProps.attachments[0]?.status).toBe(EPromptAttachmentStatus.Ready)
  })

  it('presigns a fresh upload once the held instance has expired', async () => {
    const api = await mount()
    const id = await attachLarge(api, large('huge.bin', ''))

    await act(async () => {
      multiparts[0]?.starts[0]?.fail()
      await settle()
    })
    if (multiparts[0] !== undefined) multiparts[0].expired = true

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(presigned).toHaveLength(2)
    expect(multiparts).toHaveLength(2)
    expect(multiparts[1]?.starts).toHaveLength(1)
  })

  it('does not decode a large image for an inline preview', async () => {
    const api = await mount()
    await attachLarge(api, large('huge.png', 'image/png'))

    expect(encoded).toHaveLength(0)
    expect(api().composerProps.attachments[0]?.previewUrl).toBeUndefined()
    expect(multiparts).toHaveLength(1)
  })

  it('aborts the live parts and forgets them when the chip is removed', async () => {
    const api = await mount()
    const id = await attachLarge(api, large('huge.bin', ''))

    await act(async () => {
      api().remove(id)
      await settle()
    })
    expect(api().composerProps.attachments).toEqual([])

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(multiparts).toHaveLength(1)
    expect(presigned).toHaveLength(1)
  })

  it('aborts the live parts before clearing the composer', async () => {
    const api = await mount()
    const id = await attachLarge(api, large('huge.bin', ''))

    await act(async () => {
      api().clear()
      await settle()
    })
    expect(multiparts[0]?.starts[0]?.aborted).toBe(true)
    expect(api().composerProps.attachments).toEqual([])

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(multiparts).toHaveLength(1)
    expect(presigned).toHaveLength(1)
    expect(shownErrors).toEqual([])
  })
})
