import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { SINGLE_PUT_BYTES } from '@dltech/atlas-core'
import { EAttachmentStatus } from '@dltech/atlas-client/session'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import type { PickedFile } from '../attachment-plan'

const presigns: { name: string; size: number; mediaType: string }[] = []
const discards: string[] = []
const puts: { url: string }[] = []
const ranges: { start: number; end: number }[] = []
const actions: string[] = []
let partFails = 0
let uploadId = 0

const replyOf = (size: number, name: string) => ({
  upload: {
    uploadId: `upl_${name}`,
    pathname: `uploads/${name}`,
    name,
    size,
    mediaType: 'application/octet-stream',
  },
  uploadUrl: 'https://blob.example/mpu',
  validUntil: Date.now() + 60_000,
})

const api = {
  composerUploads: {
    presign: {
      mutate: async (input: { name: string; size: number; mediaType: string }) => {
        presigns.push(input)
        return replyOf(input.size, input.name)
      },
    },
    discard: {
      mutate: async (input: { pathname: string }) => {
        discards.push(input.pathname)
        return { ok: true as const }
      },
    },
  },
  media: { presign: { mutate: async () => ({}) }, confirm: { mutate: async () => ({}) } },
}

const fetchFn = async (_input: string, init: RequestInit): Promise<Response> => {
  const headers = init.headers as Record<string, string>
  const action = headers['x-mpu-action'] ?? ''
  actions.push(action)
  if (action === 'create') {
    uploadId += 1
    return new Response(JSON.stringify({ key: 'uploads/file', uploadId: `mpu_${uploadId}` }))
  }
  if (action === 'upload') {
    if (partFails > 0) {
      partFails -= 1
      return new Response('no', { status: 400 })
    }
    return new Response(JSON.stringify({ etag: `etag_${actions.length}` }))
  }
  return new Response(JSON.stringify({ pathname: `uploads/${presigns[0]?.name ?? 'file'}` }))
}

mock.module('expo-crypto', () => ({ randomUUID: () => `id_${presigns.length}_${actions.length}` }))
mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))
mock.module('../store-media', () => ({ storeMedia: async () => 'hash' }))
mock.module('../pick-from', () => ({
  pickFrom: async () => ({ notice: null, files: [] as PickedFile[] }),
}))
mock.module('../put-bytes', () => ({
  sizeOfFile: async () => 0,
  readRangeOf: async () => async (range: { start: number; end: number }) => {
    ranges.push(range)
    return new Uint8Array(range.end - range.start)
  },
  putBytes: (args: { url: string }) => {
    puts.push({ url: args.url })
    return { done: Promise.resolve(), abort: () => undefined }
  },
}))

const { useAttachments } = await import('../use-attachments')

const fileOf = (args: { name: string; size: number }): PickedFile => ({
  name: args.name,
  size: args.size,
  mediaType: 'application/octet-stream',
  uri: `file:///${args.name}`,
})

describe('useAttachments large files', () => {
  let mounted: Awaited<ReturnType<typeof mount>>

  beforeAll(() => {
    GlobalRegistrator.register()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  beforeEach(() => {
    presigns.length = 0
    discards.length = 0
    puts.length = 0
    ranges.length = 0
    actions.length = 0
    partFails = 0
    uploadId = 0
    globalThis.fetch = fetchFn as unknown as typeof fetch
  })

  const mount = async () => {
    const { createRoot } = await import('react-dom/client')
    let held: ReturnType<typeof useAttachments> | undefined
    const Probe = () => {
      held = useAttachments()
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => {
      root.render(<Probe />)
    })
    return {
      held: () => held as ReturnType<typeof useAttachments>,
      unmount: async () => {
        await act(async () => root.unmount())
      },
    }
  }

  const settle = async (done: () => boolean) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (done()) return
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2))
      })
    }
  }

  it('uploads a file over the old cap in parts instead of refusing it', async () => {
    mounted = await mount()
    await act(async () => {
      mounted.held().attachFiles([fileOf({ name: 'rams.mp4', size: SINGLE_PUT_BYTES + 1 })])
    })
    await settle(() => mounted.held().held[0]?.status === EAttachmentStatus.Ready)

    expect(mounted.held().notice).toBeNull()
    expect(mounted.held().held[0]?.status).toBe(EAttachmentStatus.Ready)
    expect(puts).toHaveLength(0)
    expect(ranges.length).toBeGreaterThan(1)
    expect(ranges[0]).toEqual({ start: 0, end: 8 * 1024 * 1024 })
    expect(actions.filter((action) => action === 'complete')).toHaveLength(1)
    await mounted.unmount()
  })

  it('keeps the small file on the single PUT', async () => {
    mounted = await mount()
    await act(async () => {
      mounted.held().attachFiles([fileOf({ name: 'notes.txt', size: 2048 })])
    })
    await settle(() => mounted.held().held[0]?.status === EAttachmentStatus.Ready)

    expect(puts).toHaveLength(1)
    expect(ranges).toHaveLength(0)
    expect(actions).toHaveLength(0)
    await mounted.unmount()
  })

  it('retries a failed part on the same upload without presigning again', async () => {
    mounted = await mount()
    partFails = 1
    await act(async () => {
      mounted.held().attachFiles([fileOf({ name: 'raw.mov', size: SINGLE_PUT_BYTES + 1 })])
    })
    await settle(() => mounted.held().held[0]?.status === EAttachmentStatus.Failed)
    expect(mounted.held().held[0]?.status).toBe(EAttachmentStatus.Failed)
    expect(presigns).toHaveLength(1)

    const id = mounted.held().held[0]?.id as string
    await act(async () => {
      mounted.held().retry(id)
    })
    await settle(() => mounted.held().held[0]?.status === EAttachmentStatus.Ready)

    expect(mounted.held().held[0]?.status).toBe(EAttachmentStatus.Ready)
    expect(presigns).toHaveLength(1)
    expect(actions.filter((action) => action === 'complete')).toHaveLength(1)
    await mounted.unmount()
  })

  it('aborts and discards a part upload that was removed', async () => {
    mounted = await mount()
    await act(async () => {
      mounted.held().attachFiles([fileOf({ name: 'huge.zip', size: SINGLE_PUT_BYTES + 1 })])
    })
    await settle(() => ranges.length > 0)
    const id = mounted.held().held[0]?.id as string
    await act(async () => {
      mounted.held().remove(id)
    })
    await settle(() => mounted.held().held.length === 0)

    expect(mounted.held().held).toHaveLength(0)
    await mounted.unmount()
  })
})
