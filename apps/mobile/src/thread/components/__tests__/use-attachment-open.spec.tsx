import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'
import { act, type ReactNode } from 'react'

import type { AttachmentView } from '../../attachment-views'
import type { Photo } from '../../photos/photo-store'

const pushed: unknown[] = []
const photos: Photo[] = []
const galleryOpens: { id: string; uri: string | undefined }[] = []

mock.module('../../files/open-snapshot-file', () => ({
  openSnapshotFile: (args: unknown) => pushed.push(args),
}))
mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api: undefined }) }))
mock.module('../../files/open-file', () => ({
  openFile: () => undefined,
  openStoredFile: async () => true,
}))
mock.module('../../photos/open-photo', () => ({
  openGallery: () => 'gallery',
  openPhoto: (photo: Photo) => photos.push(photo),
}))

const { useAttachmentOpen } = await import('../use-attachment-open')
const { TranscriptGalleryProvider } = await import('../transcript-gallery')

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  pushed.length = 0
  photos.length = 0
  galleryOpens.length = 0
})

const referenceOf = (args: { id: string; name: string; mediaType: string }): Attachment => ({
  ...args,
  size: 100,
  source: `/atlas/home/${args.name}`,
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: `up-${args.id}`, pathname: `p/${args.id}` },
})

const viewOf = (args: {
  attachment: Attachment
  image: boolean
  uri: string | undefined
}): AttachmentView => ({
  key: args.attachment.id,
  id: args.attachment.id,
  name: args.attachment.name,
  mediaType: args.attachment.mediaType,
  size: args.attachment.size,
  image: args.image,
  uri: args.uri,
})

const screenshot = referenceOf({ id: 'shot', name: '01-check.png', mediaType: 'image/png' })
const log = referenceOf({ id: 'log', name: 'build.log', mediaType: 'text/plain' })

const openWith = async (args: {
  view: AttachmentView
  gallery?: { open: (args: { id: string; uri: string | undefined }) => boolean }
}) => {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  let open: ((view: AttachmentView) => void) | undefined
  const Probe = () => {
    open = useAttachmentOpen({
      threadId: 't1',
      sessionId: 's1',
      allowLive: true,
      attachments: [screenshot, log],
    }).open
    return null
  }
  const wrap = (children: ReactNode) =>
    args.gallery === undefined ? (
      children
    ) : (
      <TranscriptGalleryProvider
        value={{ open: args.gallery.open, reportImageCentre: () => undefined }}
      >
        {children}
      </TranscriptGalleryProvider>
    )
  await act(async () => root.render(wrap(<Probe />)))
  open?.(args.view)
  await act(async () => root.unmount())
}

describe('useAttachmentOpen', () => {
  it('opens an image file link in the photo viewer of the transcript', async () => {
    await openWith({
      view: viewOf({ attachment: screenshot, image: true, uri: undefined }),
      gallery: {
        open: (args) => {
          galleryOpens.push(args)
          return true
        },
      },
    })

    expect(galleryOpens).toEqual([{ id: 'attachment:shot', uri: undefined }])
    expect(pushed).toEqual([])
  })

  it('opens a loaded image file link in the photo viewer without a transcript', async () => {
    await openWith({
      view: viewOf({ attachment: screenshot, image: true, uri: 'https://x/a.png' }),
    })

    expect(photos.map((photo) => photo.uri)).toEqual(['https://x/a.png'])
    expect(pushed).toEqual([])
  })

  it('falls back to the saved copy page while an image has no address', async () => {
    await openWith({ view: viewOf({ attachment: screenshot, image: true, uri: undefined }) })

    expect(photos).toEqual([])
    expect(pushed).toHaveLength(1)
  })

  it('opens a file link that is not an image on the saved copy page', async () => {
    await openWith({ view: viewOf({ attachment: log, image: false, uri: undefined }) })

    expect(pushed).toEqual([
      {
        sessionId: 's1',
        snapshot: { uploadId: 'up-log', name: 'build.log', source: '/atlas/home/build.log' },
      },
    ])
  })
})
