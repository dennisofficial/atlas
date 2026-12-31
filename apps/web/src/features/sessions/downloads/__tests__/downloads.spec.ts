import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'

import type { Attachment } from '@dltech/atlas-core'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { EGallerySource } from '@/features/threads/data/transcript-gallery'

const realApiClient = { ...(await import('@/lib/api-client')) }

const upload = mock(async () => ({
  found: true,
  downloadUrl: 'https://blob.example/clip.mp4?download=1',
}))
const workspace = mock(async () => ({
  name: 'app.dmg',
  size: 9,
  downloadUrl: 'https://blob.example/app.dmg?download=1',
}))
const context = mock(async () => ({
  file: { type: 'text', path: 'plan.md', downloadUrl: 'https://r2.example/plan.md?attachment' },
}))
const media = mock(async () => ({ url: 'https://blob.example/media/abc?sig=1' }))
const change = mock(async () => ({ url: 'https://r2.example/change' }))

mock.module('@/lib/api-client', () => ({
  api: {
    composerUploads: { download: { mutate: upload } },
    files: { download: { mutate: workspace } },
    contextMirror: { read: { query: context } },
    media: { url: { query: media } },
    sessions: { changeContent: { query: change } },
  },
  cloudCall: (promise: Promise<unknown>) => promise,
}))

const downloads = await import('../downloads')
const { downloadGalleryImage } = await import('../download-gallery-image')

const saved: string[] = []
const realFetch = globalThis.fetch
const realCreate = URL.createObjectURL
let restoreClick: () => void = () => undefined

beforeAll(() => {
  registerDom()
  URL.createObjectURL = () => 'blob:saved'
  const anchor = HTMLAnchorElement.prototype
  const realClick = Object.getOwnPropertyDescriptor(anchor, 'click')
  restoreClick = () => {
    if (realClick === undefined) Reflect.deleteProperty(anchor, 'click')
    else Object.defineProperty(anchor, 'click', realClick)
  }
  HTMLAnchorElement.prototype.click = function click() {
    saved.push(this.download)
  }
})

afterEach(() => {
  saved.length = 0
  document.body.innerHTML = ''
  globalThis.fetch = realFetch
})

afterAll(async () => {
  restoreClick()
  URL.createObjectURL = realCreate
  await unregisterDom()
  mock.module('@/lib/api-client', () => realApiClient)
})

const answerFetch = (args: { type: string; status?: number }) => {
  const asked: string[] = []
  const fake = async (input: string | URL | Request) => {
    asked.push(String(input))
    return new Response('bytes', {
      status: args.status ?? 200,
      headers: { 'content-type': args.type },
    })
  }
  globalThis.fetch = Object.assign(fake, { preconnect: realFetch.preconnect })
  return asked
}

const frames = () => [...document.querySelectorAll('iframe')].map((frame) => frame.src)

const pictureOf = (name: string): Attachment => ({
  id: 'media:abc',
  name,
  mediaType: 'image/png',
  size: 5,
  content: { store: 'media', hash: 'abc' },
})

const videoAttachment: Attachment = {
  id: 'u1',
  name: 'clip.mp4',
  mediaType: 'video/mp4',
  size: 5,
  content: { store: 'upload', uploadId: 'u1', pathname: 'uploads/u1/clip.mp4' },
}

describe('downloads', () => {
  it('saves a stored video in place through a fresh attachment link', async () => {
    await downloads.downloadAttachment({ sessionId: 's1', attachment: videoAttachment })
    expect(upload).toHaveBeenLastCalledWith({
      threadId: 's1',
      pathname: 'uploads/u1/clip.mp4',
      forceDownload: true,
    })
    expect(frames()).toEqual(['https://blob.example/clip.mp4?download=1'])
  })

  it('saves a content-addressed picture under its own name', async () => {
    const asked = answerFetch({ type: 'image/png' })
    await downloads.downloadAttachment({ sessionId: 's1', attachment: pictureOf('profile.png') })
    await downloads.downloadAttachment({ sessionId: 's1', attachment: pictureOf('image') })
    expect(asked).toHaveLength(2)
    expect(saved).toEqual(['profile.png', 'image.png'])
  })

  it('has the pod store a workspace file', async () => {
    const file = { sessionId: 's1', checkoutId: 'c1', path: 'dist/app.dmg' }
    await downloads.downloadWorkspaceFile(file)
    expect(workspace).toHaveBeenLastCalledWith(file)
    expect(frames()).toEqual(['https://blob.example/app.dmg?download=1'])
  })

  it('saves the changed side of a file under its file name', async () => {
    answerFetch({ type: 'application/octet-stream' })
    await downloads.downloadChangedFile({ sessionId: 's1', checkoutId: 'c1', path: 'art/a.bin' })
    expect(saved).toEqual(['a.bin'])
  })

  it('fails instead of saving an error page or a missing file', async () => {
    answerFetch({ type: 'text/html', status: 403 })
    const attachment = pictureOf('profile.png')
    await expect(downloads.downloadAttachment({ sessionId: 's1', attachment })).rejects.toThrow(
      '403',
    )
    upload.mockImplementationOnce(async () => ({ found: false, downloadUrl: '' }))
    await expect(
      downloads.downloadAttachment({ sessionId: 's1', attachment: videoAttachment }),
    ).rejects.toThrow('no longer stored')
    expect(saved).toEqual([])
    expect(frames()).toEqual([])
  })
})

describe('downloadGalleryImage', () => {
  it('saves a context picture from the context folder', async () => {
    await downloadGalleryImage({
      sessionId: 's1',
      source: { kind: EGallerySource.Context, path: '/atlas/home/context/shot.png' },
      image: undefined,
    })
    expect(context).toHaveBeenLastCalledWith({ sessionId: 's1', path: 'shot.png' })
    expect(frames()).toEqual(['https://r2.example/plan.md?attachment'])
  })

  it('saves a tool picture the gallery does not list, from what is on screen', async () => {
    const asked = answerFetch({ type: 'image/webp' })
    await downloadGalleryImage({
      sessionId: 's1',
      source: undefined,
      image: { id: 'p', alt: 'Home page', src: 'https://blob.example/media/def' },
    })
    expect(asked).toEqual(['https://blob.example/media/def'])
    expect(saved).toEqual(['Home page.webp'])
  })
})
