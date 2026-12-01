import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import * as realSonner from 'sonner'

import { EPromptAttachmentStatus } from '@dltech/atlas-ui/ai/prompt-input'

import * as realClientSession from '@dltech/atlas-client/session'
import * as realUploads from '@/features/threads/data/composer-uploads-api'
import * as realEncode from '@/features/threads/data/image-encode'

const realSonnerExports = { ...realSonner }

type Pending = { succeed: () => void; fail: () => void }

const stores: Pending[] = []
const puts: Pending[] = []

const deferred = () => {
  let succeed = () => undefined
  let fail = () => undefined
  const done = new Promise<void>((resolve, reject) => {
    succeed = resolve
    fail = () => reject(new Error('the upload failed'))
  })
  return { done, succeed, fail }
}

mock.module('sonner', () => ({
  toast: Object.assign(() => undefined, { error: () => undefined }),
}))

mock.module('@/features/threads/data/image-encode', () => ({
  ...realEncode,
  encodeImage: async () => ({ path: 'shot.png', mediaType: 'image/png', data: 'QUJD' }),
}))

mock.module('@dltech/atlas-client/session', () => ({
  ...realClientSession,
  storeImage: async () => {
    const upload = deferred()
    stores.push({ succeed: upload.succeed, fail: upload.fail })
    await upload.done
    return 'hash-1'
  },
}))

mock.module('@/features/threads/data/composer-uploads-api', () => ({
  ...realUploads,
  discardUpload: async () => undefined,
  presignUpload: async (file: File) => ({
    uploadUrl: `https://blob.test/${file.name}`,
    upload: {
      uploadId: `upload-${file.name}`,
      pathname: `composer-uploads/u/upload-${file.name}`,
      name: file.name,
      size: file.size,
      mediaType: 'application/octet-stream',
    },
  }),
  putFile: () => {
    const upload = deferred()
    puts.push({ succeed: upload.succeed, fail: upload.fail })
    return { done: upload.done, abort: upload.fail }
  },
}))

const { useComposerAttachments } = await import('@/features/threads/data/use-composer-attachments')
const { useSessionAttachments } = await import('../use-session-attachments')

type SessionApi = ReturnType<typeof useSessionAttachments>

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('sonner', () => realSonnerExports)
  mock.module('@dltech/atlas-client/session', () => realClientSession)
  mock.module('@/features/threads/data/composer-uploads-api', () => realUploads)
  mock.module('@/features/threads/data/image-encode', () => realEncode)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  stores.length = 0
  puts.length = 0
})

const shot = () => new File(['QUJD'], 'shot.png', { type: 'image/png' })
const notes = () => new File(['x'], 'notes.txt', { type: 'text/plain' })

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const mount = async (): Promise<() => SessionApi> => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const instance = createRoot(host)
  let latest: SessionApi | undefined

  function Probe() {
    const files = useComposerAttachments()
    latest = useSessionAttachments({ files })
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

describe('useSessionAttachments retry', () => {
  it('sends each retry to the hook that holds that chip', async () => {
    const api = await mount()
    await act(async () => {
      api().attach([shot(), notes()])
      await settle()
    })
    expect(stores).toHaveLength(1)
    expect(puts).toHaveLength(1)

    await act(async () => {
      stores[0]?.fail()
      puts[0]?.fail()
      await settle()
    })
    const chips = api().composerProps.attachments
    expect(chips.map((chip) => chip.status)).toEqual([
      EPromptAttachmentStatus.Failed,
      EPromptAttachmentStatus.Failed,
    ])
    const mediaId = chips[0]?.id ?? ''
    const fileId = chips[1]?.id ?? ''

    await act(async () => {
      api().retry(mediaId)
      await settle()
    })
    expect(stores).toHaveLength(2)
    expect(puts).toHaveLength(1)

    await act(async () => {
      api().retry(fileId)
      await settle()
    })
    expect(stores).toHaveLength(2)
    expect(puts).toHaveLength(2)

    await act(async () => {
      api().retry('nobody')
      await settle()
    })
    expect(stores).toHaveLength(2)
    expect(puts).toHaveLength(2)
    expect(api().composerProps.attachments.map((chip) => chip.status)).toEqual([
      EPromptAttachmentStatus.Uploading,
      EPromptAttachmentStatus.Uploading,
    ])
  })
})
