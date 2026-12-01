import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import * as realSonner from 'sonner'

import { EPromptAttachmentStatus } from '@dltech/atlas-ui/ai/prompt-input'

import * as realClientSession from '@dltech/atlas-client/session'
import { uploadFailedNotice } from '@dltech/atlas-client/session'
import { RETRY_FAILED_FILES } from '@/features/threads/data/composer-attachments'
import * as realEncode from '@/features/threads/data/image-encode'

const realSonnerExports = { ...realSonner }

type Store = {
  bytes: Uint8Array
  progress: (fraction: number) => void
  succeed: () => void
  fail: () => void
}

const stores: Store[] = []
const encoded: File[] = []
const shownErrors: string[] = []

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
  toast: Object.assign(() => undefined, { error: (title: string) => shownErrors.push(title) }),
}))

mock.module('@/features/threads/data/image-encode', () => ({
  ...realEncode,
  encodeImage: async (args: { file: File }) => {
    encoded.push(args.file)
    return { path: 'shot.png', mediaType: 'image/png', data: 'QUJD' }
  },
}))

mock.module('@dltech/atlas-client/session', () => ({
  ...realClientSession,
  storeImage: async (args: { bytes: Uint8Array; onProgress: (fraction: number) => void }) => {
    const upload = deferred()
    stores.push({
      bytes: args.bytes,
      progress: args.onProgress,
      succeed: upload.succeed,
      fail: upload.fail,
    })
    await upload.done
    return 'hash-1'
  },
}))

const { useSessionMedia } = await import('../use-session-media')

type MediaApi = ReturnType<typeof useSessionMedia>

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('sonner', () => realSonnerExports)
  mock.module('@dltech/atlas-client/session', () => realClientSession)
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
  encoded.length = 0
  shownErrors.length = 0
})

const shot = () => new File(['QUJD'], 'shot.png', { type: 'image/png' })

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const mount = async (): Promise<() => MediaApi> => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const instance = createRoot(host)
  let latest: MediaApi | undefined

  function Probe() {
    latest = useSessionMedia()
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

const attachAndFail = async (api: () => MediaApi): Promise<string> => {
  await act(async () => {
    api().attach([shot()])
    await settle()
  })
  await act(async () => {
    stores[0]?.fail()
    await settle()
  })
  return api().composerProps.attachments[0]?.id ?? ''
}

describe('useSessionMedia retry', () => {
  it('restarts the retained file and keeps one chip with its preview', async () => {
    const api = await mount()
    await act(async () => {
      api().attach([shot()])
      await settle()
    })
    const [first] = api().composerProps.attachments
    expect(stores).toHaveLength(1)

    await act(async () => {
      stores[0]?.fail()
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
    expect(stores).toHaveLength(2)
    expect(Array.from(stores[1]?.bytes ?? [])).toEqual(Array.from(stores[0]?.bytes ?? []))

    await act(async () => {
      stores[1]?.progress(0.5)
    })
    expect(api().composerProps.attachments[0]?.progress).toBe(0.5)

    await act(async () => {
      stores[1]?.succeed()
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
    expect(stores).toHaveLength(2)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(stores).toHaveLength(2)
  })

  it('keeps a second failure retryable', async () => {
    const api = await mount()
    const id = await attachAndFail(api)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    await act(async () => {
      stores[1]?.fail()
      await settle()
    })
    expect(api().composerProps.attachments[0]?.status).toBe(EPromptAttachmentStatus.Failed)

    await act(async () => {
      api().retry(id)
      await settle()
    })
    expect(stores).toHaveLength(3)
    expect(encoded).toHaveLength(3)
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
    expect(stores).toHaveLength(1)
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
    expect(stores).toHaveLength(1)
  })

  it('cannot retry a ready chip or a restored one', async () => {
    const api = await mount()
    await act(async () => {
      api().attach([shot()])
      await settle()
    })
    await act(async () => {
      stores[0]?.succeed()
      await settle()
    })
    const ready = api().composerProps.attachments[0]
    expect(ready?.status).toBe(EPromptAttachmentStatus.Ready)

    await act(async () => {
      api().restore({
        media: [{ hash: 'hash-restored', name: 'old.png', mediaType: 'image/png', size: 3 }],
        previewOf: async () => 'data:image/png;base64,QUJD',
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
    expect(stores).toHaveLength(1)
    expect(api().composerProps.attachments).toHaveLength(2)
  })
})
